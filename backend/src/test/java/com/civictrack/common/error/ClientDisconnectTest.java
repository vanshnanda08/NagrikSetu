package com.civictrack.common.error;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** A closed browser tab must not fill the log with errors; a real fault still must. */
@ExtendWith(OutputCaptureExtension.class)
class ClientDisconnectTest {

    @RestController
    static class Failing {
        @GetMapping("/gone")
        void gone() throws Exception {
            throw new AsyncRequestNotUsableException("disconnected client");
        }

        @GetMapping("/fault")
        void fault() {
            throw new IllegalArgumentException("a real fault");
        }
    }

    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new Failing())
            .setControllerAdvice(new GlobalExceptionHandler()).build();

    @Test
    void aClosedTabIsNotLoggedAsAnError(CapturedOutput output) throws Exception {
        mvc.perform(get("/gone")).andExpect(content().string(""));
        assertThat(output).doesNotContain("Unhandled request failure");
    }

    @Test
    void aRealFaultIsStillLogged(CapturedOutput output) throws Exception {
        mvc.perform(get("/fault")).andExpect(status().isInternalServerError());
        assertThat(output).contains("Unhandled request failure");
    }
}
