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

class AnalysisRunHistoryPostgresTest extends PostgresFixtureTest {
    private static final String PATH = "/api/v1/operations/analysis-runs";
    private static final String ALERT_RUN = "/api/v1/operations/alerts/{id}/analysis-run";
    private static final String SHARED = "00000000-0000-4000-8000-000000000001";
    @Autowired MockMvc mvc;

    @Test void groupsRecentOwnedPipelinesAndPreservesRepeatedAndUnfinishedRecords() throws Exception {
        var body = mvc.perform(get(PATH).session(adminSession(mvc)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.scope.userId").value("1"))
                .andExpect(jsonPath("$.items.length()").value(20))
                .andExpect(jsonPath("$.items[0].pipelineRunId").value(SHARED))
                .andExpect(jsonPath("$.items[0].firstStartedAt").value("2026-01-02T00:00:00Z"))
                .andExpect(jsonPath("$.items[0].records.length()").value(3))
                .andExpect(jsonPath("$.items[0].records[0].stage").value("ACCOUNT_SNAPSHOT"))
                .andExpect(jsonPath("$.items[0].records[1].status").value("FAILED"))
                .andExpect(jsonPath("$.items[0].records[1].finishedAt").value("2026-01-02T00:02:00Z"))
                .andExpect(jsonPath("$.items[0].records[2].status").value("STARTED"))
                .andExpect(jsonPath("$.items[0].records[2].finishedAt").value(nullValue()))
                .andExpect(jsonPath("$.items[1].records.length()").value(4))
                .andExpect(jsonPath("$.items[19].pipelineRunId").value("older-18"))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("older-19", "errorMessage", "private-history-fixture", "APPROVAL_TEST");
        var sameId = "$.items[?(@.pipelineRunId == '" + SHARED + "')].records[*].stage";
        mvc.perform(get(PATH).session(adminSession(mvc, "fixture-other"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.scope.userId").value("20"))
                .andExpect(jsonPath(sameId).value(org.hamcrest.Matchers.contains("AI_RECOMMENDATION")));
    }

    @Test void linksOnlyReadableRecommendationsToTheirExactAttempts() throws Exception {
        String records = "$.items[2].records";
        mvc.perform(get(PATH).session(adminSession(mvc)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[2].pipelineRunId").value("older-1"))
                .andExpect(jsonPath(records + ".length()").value(4))
                .andExpect(jsonPath(records + "[0].recommendations").isEmpty())
                .andExpect(jsonPath(records + "[1].recommendations.length()").value(1))
                .andExpect(jsonPath(records + "[1].recommendations[0].id").value("4001"))
                .andExpect(jsonPath(records + "[2].status").value("FAILED"))
                .andExpect(jsonPath(records + "[2].recommendations").isEmpty())
                .andExpect(jsonPath(records + "[3].recommendations.length()").value(1))
                .andExpect(jsonPath(records + "[3].recommendations[0].id").value("4003"))
                .andExpect(jsonPath(records + "[3].recommendations[0].market").value("KRW-XRP"))
                .andExpect(jsonPath(records + "[3].recommendations[0].action").value("HOLD"));
    }

    @Test void rejectsAnonymousReadsOtherRolesOverridesAndWrites() throws Exception {
        var session = adminSession(mvc);
        mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        mvc.perform(get(PATH).with(user("viewer").roles("VIEWER"))).andExpect(status().isForbidden());
        mvc.perform(get(PATH).session(session).param("userId", "20")).andExpect(status().isBadRequest());
        mvc.perform(post(PATH).session(session).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(delete(PATH).session(session).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(get(PATH).session(adminSession(mvc, "fixture-pnl")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
    }

    @Test void opensAnOwnedRunOutsideTheRecentTwentyWithoutMixingAnotherUsersStages() throws Exception {
        var response = mvc.perform(get(ALERT_RUN, 9102).session(adminSession(mvc)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scope.userId").value("1"))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].pipelineRunId").value("older-19"))
                .andExpect(jsonPath("$.items[0].firstStartedAt").value("2025-12-13T00:00:00Z"))
                .andExpect(jsonPath("$.items[0].records.length()").value(1))
                .andExpect(jsonPath("$.items[0].records[0].stage").value("ACCOUNT_SNAPSHOT"))
                .andExpect(jsonPath("$.items[0].records[0].status").value("FAILED"))
                .andExpect(jsonPath("$.items[0].records[0].finishedAt").value("2025-12-13T00:00:00Z"))
                .andReturn().getResponse().getContentAsString();
        assertThat(response).doesNotContain("errorMessage", "private-history-fixture", "MARKET_UNIVERSE");
    }

    @Test void returnsEmptyForAnOwnedFailureWithMissingOrOutOfScopeRunRecords() throws Exception {
        mvc.perform(get(ALERT_RUN, 9105).session(adminSession(mvc)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get(ALERT_RUN, 9106).session(adminSession(mvc, "fixture-pnl")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
    }

    @Test void alertRunRejectsForeignUnownedWrongTypeAndUnlistedRequests() throws Exception {
        var session = adminSession(mvc);
        mvc.perform(get(ALERT_RUN, 9102)).andExpect(status().isUnauthorized());
        mvc.perform(get(ALERT_RUN, 9102).with(user("viewer").roles("VIEWER"))).andExpect(status().isForbidden());
        mvc.perform(get(ALERT_RUN, 9102).session(adminSession(mvc, "fixture-other")))
                .andExpect(status().isNotFound());
        for (long id : new long[] {9101, 9104, 9999}) {
            mvc.perform(get(ALERT_RUN, id).session(session)).andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        }
        mvc.perform(get(ALERT_RUN, "not-an-id").session(session)).andExpect(status().isBadRequest());
        mvc.perform(get(ALERT_RUN, 9102).session(session).param("userId", "20")).andExpect(status().isBadRequest());
        mvc.perform(post(ALERT_RUN, 9102).session(session).with(csrf())).andExpect(status().isForbidden());
    }
}
