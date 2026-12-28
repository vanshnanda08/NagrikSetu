package com.civictrack.common.error;

import com.civictrack.issue.IssueNotFoundException;
import com.civictrack.issue.policy.ForbiddenTransitionException;
import com.civictrack.issue.policy.IllegalTransitionException;
import com.civictrack.issue.policy.TransitionGuardException;
import com.civictrack.user.auth.EmailAlreadyRegisteredException;
import com.civictrack.user.auth.InvalidCredentialsException;
import com.civictrack.moderation.ModerationRefusedException;
import com.civictrack.verification.AlreadyVerifiedException;
import com.civictrack.verification.VerificationNotOpenException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.net.URI;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;

/**
 * Turns validation and application errors into structured API responses using
 * Spring's {@link ProblemDetail}.
 *
 * <p>Each problem carries a stable {@code type} URI so a client can branch on
 * the failure without string-matching a human-readable message, and the extra
 * properties give the client what it needs to act. A low-accuracy rejection,
 * for instance, returns the threshold, so the UI can say how far off the fix
 * was and offer manual pin placement rather than a generic error toast.
 */
@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

    private static final String BASE = "https://civictrack.example/problems/";

    /** A refused field as a sentence. Our own messages already name it; the standard ones ("must ...") do not. */
    static String sentence(String field, String message) {
        String text = message == null ? "is not valid" : message;
        if (text.startsWith("must ") || text.startsWith("is ")) {
            text = field.replaceAll("([a-z])([A-Z])", "$1 $2").toLowerCase(java.util.Locale.ROOT) + " " + text;
        }
        text = Character.toUpperCase(text.charAt(0)) + text.substring(1);
        return text.endsWith(".") ? text : text + ".";
    }

    /** Says how long the wait is, unless the message already says to retry soon. */
    static String withWait(String message, long seconds) {
        if (message.contains("shortly")) {
            return message;
        }
        long minutes = Math.max(1, (seconds + 59) / 60);
        String wait = minutes == 1 ? "a minute"
                : minutes < 90 ? "about " + minutes + " minutes" : "about " + ((minutes + 30) / 60) + " hours";
        return message + " Try again in " + wait + ".";
    }

    @ExceptionHandler(com.civictrack.abuse.RateLimitExceededException.class)
    ResponseEntity<ProblemDetail> onRateLimit(com.civictrack.abuse.RateLimitExceededException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.TOO_MANY_REQUESTS,
                withWait(ex.getMessage(), ex.retryAfterSeconds()));
        pd.setType(URI.create(BASE + "rate-limit-exceeded"));
        pd.setTitle("Too many requests");
        pd.setProperty("retryAfterSeconds", ex.retryAfterSeconds());
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", Long.toString(ex.retryAfterSeconds()))
                .body(pd);
    }

    @ExceptionHandler(com.civictrack.abuse.ReportIdentityException.class)
    ProblemDetail onMissingReportIdentity(com.civictrack.abuse.ReportIdentityException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.getMessage());
        pd.setType(URI.create(BASE + "report-identity-required"));
        pd.setTitle("Device identifier required");
        return pd;
    }

    @ExceptionHandler(LowAccuracyException.class)
    ProblemDetail onLowAccuracy(LowAccuracyException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_ENTITY, ex.getMessage());
        pd.setType(URI.create(BASE + "gps-accuracy-too-low"));
        pd.setTitle("GPS accuracy too low");
        pd.setProperty("accuracyM", ex.getAccuracyM());
        pd.setProperty("maxAccuracyM", ex.getMaxAccuracyM());
        pd.setProperty("remedy", "Ask the user to place the pin manually on the map");
        return pd;
    }

    @ExceptionHandler(UnknownCategoryException.class)
    ProblemDetail onUnknownCategory(UnknownCategoryException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.getMessage());
        pd.setType(URI.create(BASE + "unknown-category"));
        pd.setTitle("Unknown category");
        pd.setProperty("categoryCode", ex.getCode());
        return pd;
    }

    @ExceptionHandler(OutsideServiceAreaException.class)
    ProblemDetail onOutsideServiceArea(OutsideServiceAreaException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_ENTITY, ex.getMessage());
        pd.setType(URI.create(BASE + "outside-service-area"));
        pd.setTitle("Outside service area");
        return pd;
    }


    // ------------------------------------------------------------------
    // phase 3: the state machine
    //
    // Three different refusals, three different statuses, because they are
    // three different facts and a client can act on each differently.
    // ------------------------------------------------------------------

    /**
     * The move does not exist in the transition table at all. 409, because the
     * request is well-formed and the caller is entitled to make it -- it just
     * conflicts with the state the issue is actually in, and the same request
     * might succeed later.
     */
    @ExceptionHandler(IllegalTransitionException.class)
    ProblemDetail onIllegalTransition(IllegalTransitionException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setType(URI.create(BASE + "illegal-transition"));
        pd.setTitle("Illegal status transition");
        pd.setProperty("from", ex.getFrom().name());
        pd.setProperty("to", ex.getTo().name());
        return pd;
    }

    /**
     * The move exists but this role may not make it. 403, and the message says
     * so plainly -- a staff member who tries to resolve their own ticket should
     * be told that staff cannot, not that the move does not exist.
     */
    @ExceptionHandler(ForbiddenTransitionException.class)
    ProblemDetail onForbiddenTransition(ForbiddenTransitionException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, ex.getMessage());
        pd.setType(URI.create(BASE + "forbidden-transition"));
        pd.setTitle("Transition not permitted for this role");
        pd.setProperty("role", ex.getRole().name());
        pd.setProperty("from", ex.getFrom().name());
        pd.setProperty("to", ex.getTo().name());
        return pd;
    }

    /**
     * A precondition failed. 409 with the guard's name, so a client can react
     * to PROOF_PHOTO_PRESENT specifically -- by opening the camera -- rather
     * than by matching on prose.
     */
    @ExceptionHandler(TransitionGuardException.class)
    ProblemDetail onGuardFailure(TransitionGuardException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setType(URI.create(BASE + "transition-guard-failed"));
        pd.setTitle("Transition precondition not met");
        pd.setProperty("guard", ex.getGuard());
        return pd;
    }

    /** Another permitted writer committed first; stale input is not a server failure. */
    @ExceptionHandler({org.springframework.dao.OptimisticLockingFailureException.class,
            jakarta.persistence.OptimisticLockException.class})
    ProblemDetail onConcurrentUpdate(Exception ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "This complaint changed while you were working. Reload it, review the latest details, and try again.");
        pd.setType(URI.create(BASE + "concurrent-update"));
        pd.setTitle("Complaint changed");
        return pd;
    }

    // ------------------------------------------------------------------
    // phase 6: verification
    // ------------------------------------------------------------------

    /**
     * 409 carrying the recorded verdict, so the client can show the citizen
     * what they already said (blueprint 3.12) instead of an error.
     */
    @ExceptionHandler(AlreadyVerifiedException.class)
    ProblemDetail onAlreadyVerified(AlreadyVerifiedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setType(URI.create(BASE + "already-verified"));
        pd.setTitle("Already answered");
        pd.setProperty("verdict", ex.getVerdict().name());
        return pd;
    }

    /** 409: the vote has closed, or never opened. Names the current status. */
    @ExceptionHandler(VerificationNotOpenException.class)
    ProblemDetail onVerificationNotOpen(VerificationNotOpenException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setType(URI.create(BASE + "verification-not-open"));
        pd.setTitle("Not waiting for verification");
        pd.setProperty("status", ex.getStatus().name());
        return pd;
    }

    // ------------------------------------------------------------------
    // phase 7: moderation
    // ------------------------------------------------------------------

    /** 409: the split, merge or recategorisation cannot be made, and the detail says why. */
    @ExceptionHandler(ModerationRefusedException.class)
    ProblemDetail onModerationRefused(ModerationRefusedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setType(URI.create(BASE + "moderation-refused"));
        pd.setTitle("Cannot do that to this issue");
        return pd;
    }

    @ExceptionHandler(com.civictrack.issue.ReassignmentRefusedException.class)
    ProblemDetail onReassignmentRefused(com.civictrack.issue.ReassignmentRefusedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setType(URI.create(BASE + "reassignment-refused"));
        pd.setTitle("Cannot hand over this work");
        return pd;
    }

    @ExceptionHandler(com.civictrack.dashboard.AnalyticsRefusedException.class)
    ProblemDetail onAnalyticsRefused(com.civictrack.dashboard.AnalyticsRefusedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(ex.status(), ex.getMessage());
        pd.setType(URI.create(BASE + "analytics-scope"));
        pd.setTitle("Cannot show those analytics");
        return pd;
    }

    @ExceptionHandler(com.civictrack.dashboard.WardNotFoundException.class)
    ProblemDetail onWardNotFound(com.civictrack.dashboard.WardNotFoundException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
        pd.setType(URI.create(BASE + "ward-not-found"));
        pd.setTitle("Ward not found");
        return pd;
    }

    @ExceptionHandler(IssueNotFoundException.class)
    ProblemDetail onIssueNotFound(IssueNotFoundException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
        pd.setType(URI.create(BASE + "issue-not-found"));
        pd.setTitle("Issue not found");
        return pd;
    }

    /**
     * 401 rather than 403: the caller failed to prove who they are, which is a
     * different thing from being known and not permitted. One message covers
     * unknown account, wrong password, disabled account and an account seeded
     * without a password, because distinguishing them is a free
     * account-enumeration oracle.
     */
    @ExceptionHandler(InvalidCredentialsException.class)
    ProblemDetail onInvalidCredentials(InvalidCredentialsException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, ex.getMessage());
        pd.setType(URI.create(BASE + "invalid-credentials"));
        pd.setTitle("Authentication failed");
        return pd;
    }

    /** 409: a profile change that is well-formed but cannot be made; the detail says why. */
    @ExceptionHandler(com.civictrack.user.ProfileRefusedException.class)
    ProblemDetail onProfileRefused(com.civictrack.user.ProfileRefusedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setType(URI.create(BASE + "profile-refused"));
        pd.setTitle("Cannot make that change");
        return pd;
    }

    @ExceptionHandler(EmailAlreadyRegisteredException.class)
    ProblemDetail onDuplicateRegistration(EmailAlreadyRegisteredException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        pd.setType(URI.create(BASE + "account-exists"));
        pd.setTitle("Account already exists");
        return pd;
    }

    /**
     * A path variable or query parameter that could not be converted to the
     * type the handler declares -- a ticket reference where a UUID belongs,
     * most often, because somebody pasted the reference they were given into
     * the URL bar.
     *
     * <p>Without this handler Spring answers with its own error response,
     * which carries no RFC 7807 body at all. The client cannot tell an
     * unparseable id from a dropped connection, so it renders "the server
     * could not be reached" over a request the server received, understood
     * and correctly refused. That was a real defect on /issues/{id}: a
     * reference-shaped URL produced a connection error.
     *
     * <p>400 rather than 404: the resource is not missing, the request is
     * malformed. The {@code parameter} property lets a client say which part
     * of the URL was wrong without parsing prose.
     */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ProblemDetail onTypeMismatch(MethodArgumentTypeMismatchException ex) {
        String required = ex.getRequiredType() == null ? "the expected type"
                : ex.getRequiredType().getSimpleName();
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(
                HttpStatus.BAD_REQUEST,
                "'" + ex.getName() + "' is not a " + required + ".");
        pd.setType(URI.create(BASE + "malformed-parameter"));
        pd.setTitle("Malformed parameter");
        pd.setProperty("parameter", ex.getName());
        pd.setProperty("requiredType", required);
        return pd;
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail onValidationFailure(MethodArgumentNotValidException ex) {
        String detail = ex.getBindingResult().getFieldErrors().stream()
                .map(fe -> sentence(fe.getField(), fe.getDefaultMessage()))
                .collect(Collectors.joining(" "));
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, detail);
        pd.setType(URI.create(BASE + "validation-failed"));
        pd.setTitle("Request validation failed");
        return pd;
    }

    @ExceptionHandler(AccessDeniedException.class)
    ProblemDetail onAccessDenied(AccessDeniedException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(
                HttpStatus.FORBIDDEN, "Your account is not permitted to perform this action.");
        pd.setType(URI.create(BASE + "access-denied"));
        pd.setTitle("Access denied");
        return pd;
    }

    /** Last resort: log the diagnostic server-side and expose no implementation detail. */
    @ExceptionHandler({org.springframework.http.converter.HttpMessageNotReadableException.class,
            org.springframework.web.bind.MissingServletRequestParameterException.class})
    ProblemDetail onMalformedRequest(Exception ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "The request is malformed or is missing a required field.");
    }

    @ExceptionHandler(org.springframework.web.servlet.resource.NoResourceFoundException.class)
    ProblemDetail onMissingRoute(Exception ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "That resource does not exist.");
    }

    @ExceptionHandler(org.springframework.web.HttpRequestMethodNotSupportedException.class)
    ProblemDetail onWrongMethod(Exception ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.METHOD_NOT_ALLOWED, "That method is not supported for this resource.");
    }

    @ExceptionHandler(org.springframework.web.server.ResponseStatusException.class)
    ProblemDetail onStatus(org.springframework.web.server.ResponseStatusException ex) {
        return ProblemDetail.forStatusAndDetail(ex.getStatusCode(), ex.getReason() == null ? "Request refused." : ex.getReason());
    }

    /** Somebody closed the page while the live dashboard was connected. Nobody is left to answer, and it is not a fault. */
    @ExceptionHandler(org.springframework.web.context.request.async.AsyncRequestNotUsableException.class)
    void onClientGone(Exception ex) {
        log.debug("Client disconnected: {}", ex.getMessage());
    }

    @ExceptionHandler(Exception.class)
    ProblemDetail onUnexpected(Exception ex) {
        log.error("Unhandled request failure", ex);
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(
                HttpStatus.INTERNAL_SERVER_ERROR,
                "The request could not be completed. Retry; if it keeps failing, quote the time of this error.");
        pd.setType(URI.create(BASE + "internal-error"));
        pd.setTitle("Request failed");
        return pd;
    }
}
