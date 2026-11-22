package io.github.suover.cryptotradingbot.operations;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import io.github.suover.cryptotradingbot.support.PostgresFixtureTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

class OperationsAlertPostgresTest extends PostgresFixtureTest {
    private static final String ALERTS = "/api/v1/operations/alerts";
    @Autowired MockMvc mvc;

    @Test void onlyShowsOwnedAlertsWithStablePagingAndSeparateDeliveryAndResolution() throws Exception {
        var session = adminSession(mvc);
        var body = mvc.perform(get(ALERTS).session(session).param("size", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scope.userId").value("1"))
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.items[0].id").value("9102"))
                .andExpect(jsonPath("$.items[0].alertType").value("PIPELINE_FAILURE"))
                .andExpect(jsonPath("$.items[0].severity").value("CRITICAL"))
                .andExpect(jsonPath("$.items[0].message").value("Fixture analysis failure"))
                .andExpect(jsonPath("$.items[0].deliveryStatus").value("FAILED"))
                .andExpect(jsonPath("$.items[0].sentAt").value(nullValue()))
                .andExpect(jsonPath("$.items[0].resolvedAt").value(nullValue()))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("dedupKey", "errorCode", "pipelineRunId", "private-alert-key",
                "Fixture unassigned alert", "Fixture other account alert");
        mvc.perform(get(ALERTS).session(session).param("page", "1").param("size", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].id").value("9101"))
                .andExpect(jsonPath("$.items[0].deliveryStatus").value("SENT"))
                .andExpect(jsonPath("$.items[0].sentAt").value("2026-01-01T00:01:00Z"))
                .andExpect(jsonPath("$.items[0].resolvedAt").value("2026-01-01T00:02:00Z"));
        mvc.perform(get(ALERTS).session(adminSession(mvc, "fixture-other")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scope.userId").value("20"))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].id").value("9103"))
                .andExpect(jsonPath("$.items[0].deliveryStatus").value("SENT"))
                .andExpect(jsonPath("$.items[0].resolvedAt").value(nullValue()));
    }

    @Test void requiresSessionAndRejectsWritesAndScopeOrPaginationOverrides() throws Exception {
        var session = adminSession(mvc);
        mvc.perform(get(ALERTS)).andExpect(status().isUnauthorized());
        mvc.perform(get(ALERTS).with(user("viewer").roles("VIEWER"))).andExpect(status().isForbidden());
        mvc.perform(get(ALERTS).session(session).param("userId", "20")).andExpect(status().isBadRequest());
        mvc.perform(get(ALERTS).session(session).param("page", "0", "1")).andExpect(status().isBadRequest());
        mvc.perform(get(ALERTS).session(session).param("size", "101")).andExpect(status().isBadRequest());
        mvc.perform(post(ALERTS).session(session).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(delete(ALERTS).session(session).with(csrf())).andExpect(status().isForbidden());
    }
}
