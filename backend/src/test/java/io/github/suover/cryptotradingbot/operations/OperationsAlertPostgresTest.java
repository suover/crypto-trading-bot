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
                .andExpect(jsonPath("$.totalElements").value(5))
                .andExpect(jsonPath("$.totalPages").value(5))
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
                .andExpect(jsonPath("$.totalElements").value(5))
                .andExpect(jsonPath("$.items[0].id").value("9103"))
                .andExpect(jsonPath("$.items[0].deliveryStatus").value("SENT"))
                .andExpect(jsonPath("$.items[0].resolvedAt").value(nullValue()));
    }

    @Test void linksOnlyReadableLiveOrdersAndLooksUpTheOrderOutsideTheFirstPage() throws Exception {
        var session = adminSession(mvc, "fixture-other");
        String body = mvc.perform(get(ALERTS).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].id").value("9103"))
                .andExpect(jsonPath("$.items[0].linkedOrderId").value("9702"))
                .andExpect(jsonPath("$.items[1].id").value("9110"))
                .andExpect(jsonPath("$.items[1].linkedOrderId").value(nullValue()))
                .andExpect(jsonPath("$.items[2].id").value("9109"))
                .andExpect(jsonPath("$.items[2].linkedOrderId").value(nullValue()))
                .andExpect(jsonPath("$.items[3].id").value("9108"))
                .andExpect(jsonPath("$.items[3].linkedOrderId").value(nullValue()))
                .andExpect(jsonPath("$.items[4].id").value("9107"))
                .andExpect(jsonPath("$.items[4].linkedOrderId").value(nullValue()))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("9712", "9703", "orderLogId");

        String orders = "/api/v1/portfolio/orders";
        mvc.perform(get(orders).session(session).param("size", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].id").value("9703"));
        mvc.perform(get(orders).session(session).param("orderId", "9702"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].id").value("9702"))
                .andExpect(jsonPath("$.items[0].status").value("LIVE_UNKNOWN"));
        var otherSession = adminSession(mvc);
        mvc.perform(get(ALERTS).session(otherSession))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id == '9103')]").isEmpty());
        mvc.perform(get(orders).session(otherSession).param("orderId", "9702"))
                .andExpect(status().isNotFound());
    }

    @Test void appliesTheOwnedKoreanDateRangeAndTypeBeforeCountingAndPaging() throws Exception {
        var session = adminSession(mvc, "fixture-pnl");
        for (var expected : new String[][] {{"0", "9115"}, {"1", "9106"}, {"2", "9114"}}) {
            mvc.perform(get(ALERTS).session(session).param("from", "2026-01-01").param("to", "2026-01-01")
                            .param("type", "PIPELINE_FAILURE").param("size", "1").param("page", expected[0]))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.scope.userId").value("22"))
                    .andExpect(jsonPath("$.totalElements").value(3))
                    .andExpect(jsonPath("$.totalPages").value(3))
                    .andExpect(jsonPath("$.items[0].id").value(expected[1]));
        }
        mvc.perform(get(ALERTS).session(session).param("from", "2026-01-01").param("to", "2026-01-01")
                        .param("type", "STALE_LIVE_ORDER"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].id").value("9117"));
        mvc.perform(get(ALERTS).session(session).param("to", "2025-12-31"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].id").value("9113"));
        mvc.perform(get(ALERTS).session(session).param("from", "2026-01-02"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].id").value("9116"));
        mvc.perform(get(ALERTS).session(session).param("from", "2026-01-03").param("type", "PIPELINE_FAILURE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0))
                .andExpect(jsonPath("$.items").isEmpty());
    }

    @Test void requiresSessionAndRejectsWritesAndScopeOrPaginationOverrides() throws Exception {
        var session = adminSession(mvc);
        mvc.perform(get(ALERTS)).andExpect(status().isUnauthorized());
        mvc.perform(get(ALERTS).with(user("viewer").roles("VIEWER"))).andExpect(status().isForbidden());
        mvc.perform(get(ALERTS).session(session).param("userId", "20")).andExpect(status().isBadRequest());
        mvc.perform(get(ALERTS).session(session).param("page", "0", "1")).andExpect(status().isBadRequest());
        mvc.perform(get(ALERTS).session(session).param("size", "101")).andExpect(status().isBadRequest());
        mvc.perform(get(ALERTS).session(session).param("from", "2026-02-30")).andExpect(status().isBadRequest());
        mvc.perform(get(ALERTS).session(session).param("to", "2026-1-01")).andExpect(status().isBadRequest());
        mvc.perform(get(ALERTS).session(session).param("from", "2026-01-03").param("to", "2026-01-01"))
                .andExpect(status().isBadRequest());
        mvc.perform(get(ALERTS).session(session).param("type", "UNKNOWN")).andExpect(status().isBadRequest());
        mvc.perform(get(ALERTS).session(session).param("type", "PIPELINE_FAILURE", "STALE_LIVE_ORDER"))
                .andExpect(status().isBadRequest());
        mvc.perform(post(ALERTS).session(session).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(delete(ALERTS).session(session).with(csrf())).andExpect(status().isForbidden());
    }
}
