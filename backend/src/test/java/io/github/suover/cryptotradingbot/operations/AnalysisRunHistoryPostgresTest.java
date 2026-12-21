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
    private static final String RECOMMENDATION_RUN = "/api/v1/operations/recommendations/{id}/analysis-run";
    private static final String SHARED = "00000000-0000-4000-8000-000000000001";
    @Autowired MockMvc mvc;

    @Test void groupsRecentOwnedPipelinesAndPreservesRepeatedAndUnfinishedRecords() throws Exception {
        var session = adminSession(mvc);
        var body = mvc.perform(get(PATH).session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.scope.userId").value("1"))
                .andExpect(jsonPath("$.items.length()").value(20))
                .andExpect(jsonPath("$.items[0].pipelineRunId").value(SHARED))
                .andExpect(jsonPath("$.items[0].firstStartedAt").value("2026-01-02T00:00:00Z"))
                .andExpect(jsonPath("$.items[0].records.length()").value(3))
                .andExpect(jsonPath("$.items[0].records[0].stage").value("ACCOUNT_SNAPSHOT"))
                .andExpect(jsonPath("$.items[0].records[0].rankingPolicy").value(nullValue()))
                .andExpect(jsonPath("$.items[0].records[1].status").value("FAILED"))
                .andExpect(jsonPath("$.items[0].records[1].finishedAt").value("2026-01-02T00:02:00Z"))
                .andExpect(jsonPath("$.items[0].records[1].rankingPolicy.mode").value("BASELINE"))
                .andExpect(jsonPath("$.items[0].records[1].rankingPolicy.replaySnapshotId").value(nullValue()))
                .andExpect(jsonPath("$.items[0].records[2].status").value("STARTED"))
                .andExpect(jsonPath("$.items[0].records[2].finishedAt").value(nullValue()))
                .andExpect(jsonPath("$.items[0].records[2].rankingPolicy.mode").value("BASELINE"))
                .andExpect(jsonPath("$.items[0].records[2].rankingPolicy.replaySnapshotId").value(nullValue()))
                .andExpect(jsonPath("$.items[0].failureAlerts").isEmpty())
                .andExpect(jsonPath("$.items[1].records.length()").value(4))
                .andExpect(jsonPath("$.items[1].records[1].rankingPolicy.mode").value("BASELINE"))
                .andExpect(jsonPath("$.items[1].records[1].rankingPolicy.universeMode").value("DYNAMIC"))
                .andExpect(jsonPath("$.items[1].records[1].rankingPolicy.replaySnapshotId").value("101"))
                .andExpect(jsonPath("$.items[1].failureAlerts").isEmpty())
                .andExpect(jsonPath("$.items[3].pipelineRunId").value("older-2"))
                .andExpect(jsonPath("$.items[3].records[1].rankingPolicy.mode").value(nullValue()))
                .andExpect(jsonPath("$.items[3].records[1].rankingPolicy.universeMode").value("STATIC"))
                .andExpect(jsonPath("$.items[3].records[1].rankingPolicy.replaySnapshotId").value("102"))
                .andExpect(jsonPath("$.items[4].pipelineRunId").value("older-3"))
                .andExpect(jsonPath("$.items[4].records[1].rankingPolicy").value(nullValue()))
                .andExpect(jsonPath("$.items[5].records[1].rankingPolicy.universeMode").value("STATIC"))
                .andExpect(jsonPath("$.items[5].records[1].rankingPolicy.replaySnapshotId").value(nullValue()))
                .andExpect(jsonPath("$.items[6].records[1].rankingPolicy.mode").value("BASELINE"))
                .andExpect(jsonPath("$.items[6].records[1].rankingPolicy.universeMode").value("DYNAMIC"))
                .andExpect(jsonPath("$.items[6].records[1].rankingPolicy.replaySnapshotId").value(nullValue()))
                .andExpect(jsonPath("$.items[19].pipelineRunId").value("older-18"))
                .andExpect(jsonPath("$.nextCursor.pipelineRunId").value("older-18-tie"))
                .andExpect(jsonPath("$.nextCursor.firstStartedAt").value("2025-12-14T00:00:00Z"))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("older-19", "older-linked", "errorMessage", "private-history-fixture", "APPROVAL_TEST");
        assertThat(body).doesNotContain("fixture-inconsistent-signature", "fixture-private-blocklist", "policyData");
        verifyDateRangeAndOlderPage(session);
        var older = mvc.perform(get(RECOMMENDATION_RUN, 4002).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scope.userId").value("1"))
                .andExpect(jsonPath("$.alert").doesNotExist())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].pipelineRunId").value("older-linked"))
                .andExpect(jsonPath("$.items[0].records.length()").value(3))
                .andExpect(jsonPath("$.items[0].records[0].stage").value("ACCOUNT_SNAPSHOT"))
                .andExpect(jsonPath("$.items[0].records[1].status").value("FAILED"))
                .andExpect(jsonPath("$.items[0].records[1].recommendations").isEmpty())
                .andExpect(jsonPath("$.items[0].records[2].id").value("4002"))
                .andExpect(jsonPath("$.items[0].records[2].recommendations[0].id").value("4002"))
                .andReturn().getResponse().getContentAsString();
        assertThat(older).doesNotContain("PORTFOLIO_VALUATION", "errorMessage", "private-history-fixture");
        var sameId = "$.items[?(@.pipelineRunId == '" + SHARED + "')].records[*].stage";
        var other = adminSession(mvc, "fixture-other");
        mvc.perform(get(PATH).session(other)).andExpect(status().isOk())
                .andExpect(jsonPath("$.scope.userId").value("20"))
                .andExpect(jsonPath(sameId).value(org.hamcrest.Matchers.contains("AI_RECOMMENDATION")));
        mvc.perform(get(RECOMMENDATION_RUN, 4002).session(other)).andExpect(status().isNotFound());
        mvc.perform(get(RECOMMENDATION_RUN, 9007199254741003L).session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get(PATH).session(other).param("from", "2025-12-11").param("to", "2025-12-11"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.scope.userId").value("20"))
                .andExpect(jsonPath("$.items[0].records.length()").value(1))
                .andExpect(jsonPath("$.items[0].records[0].stage").value("PORTFOLIO_VALUATION"));
    }

    private void verifyDateRangeAndOlderPage(org.springframework.mock.web.MockHttpSession session) throws Exception {
        mvc.perform(get(PATH).session(session).param("startAt", "2025-12-14T00:00:00Z")
                        .param("startRunId", "older-18-tie"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].pipelineRunId").value(org.hamcrest.Matchers.contains(
                        "older-18-tie", "older-19", "boundary-after", "older-linked", "boundary-before")))
                .andExpect(jsonPath("$.items[1].failureAlerts.length()").value(1))
                .andExpect(jsonPath("$.items[1].failureAlerts[0].message").value("Fixture analysis failure"))
                .andExpect(jsonPath("$.nextCursor").value(nullValue()));
        mvc.perform(get(PATH).session(session).param("from", "2025-12-11").param("to", "2025-12-11"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].pipelineRunId").value("older-linked"))
                .andExpect(jsonPath("$.items[0].firstStartedAt").value("2025-12-10T15:00:00Z"))
                .andExpect(jsonPath("$.items[0].records.length()").value(3))
                .andExpect(jsonPath("$.items[0].records[1].status").value("FAILED"))
                .andExpect(jsonPath("$.items[0].records[2].startedAt").value("2025-12-11T15:02:00Z"))
                .andExpect(jsonPath("$.items[0].records[2].recommendations[0].id").value("4002"))
                .andExpect(jsonPath("$.nextCursor").value(nullValue()));
        mvc.perform(get(PATH).session(session).param("from", "2026-01-03"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get(PATH).session(session).param("to", "2025-12-10"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[*].pipelineRunId")
                        .value(org.hamcrest.Matchers.contains("boundary-before")));
    }

    @Test void keepsRecommendationsOnTheirAttemptsAndFailureAlertsOnTheRun() throws Exception {
        var session = adminSession(mvc);
        String records = "$.items[2].records";
        String alerts = "$.items[2].failureAlerts";
        var response = mvc.perform(get(PATH).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[2].pipelineRunId").value("older-1"))
                .andExpect(jsonPath(alerts + "[*].id").value(org.hamcrest.Matchers.contains("9111", "9112")))
                .andExpect(jsonPath(alerts + "[0].message").value("Fixture failure before retry"))
                .andExpect(jsonPath(alerts + "[0].createdAt").value("2025-12-31T23:59:00Z"))
                .andExpect(jsonPath(records + ".length()").value(4))
                .andExpect(jsonPath(records + "[0].recommendations").isEmpty())
                .andExpect(jsonPath(records + "[1].recommendations.length()").value(1))
                .andExpect(jsonPath(records + "[1].recommendations[0].id").value("4001"))
                .andExpect(jsonPath(records + "[2].status").value("FAILED"))
                .andExpect(jsonPath(records + "[2].recommendations").isEmpty())
                .andExpect(jsonPath(records + "[3].recommendations.length()").value(1))
                .andExpect(jsonPath(records + "[3].recommendations[0].id").value("4003"))
                .andExpect(jsonPath(records + "[3].recommendations[0].market").value("KRW-XRP"))
                .andExpect(jsonPath(records + "[3].recommendations[0].action").value("HOLD"))
                .andReturn().getResponse().getContentAsString();
        assertThat(response).doesNotContain("private-history-fixture", "private-alert-key", "deliveryStatus");
        mvc.perform(get(ALERT_RUN, 9111).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.alert.id").value("9111"))
                .andExpect(jsonPath("$.alert.message").value("Fixture failure before retry"));
        mvc.perform(get(ALERT_RUN, 9112).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.alert.id").value("9112"))
                .andExpect(jsonPath("$.alert.message").value("Fixture earlier failure in the same run"));
    }

    @Test void rejectsAnonymousReadsOtherRolesOverridesAndWrites() throws Exception {
        var session = adminSession(mvc);
        mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        mvc.perform(get(PATH).with(user("viewer").roles("VIEWER"))).andExpect(status().isForbidden());
        mvc.perform(get(PATH).session(session).param("userId", "20")).andExpect(status().isBadRequest());
        mvc.perform(get(PATH).session(session).param("from", "2025-02-29")).andExpect(status().isBadRequest());
        mvc.perform(get(PATH).session(session).param("from", "2025-12-12").param("to", "2025-12-11"))
                .andExpect(status().isBadRequest());
        mvc.perform(get(PATH).session(session).param("to", "2025-12-11", "2025-12-12"))
                .andExpect(status().isBadRequest());
        mvc.perform(get(PATH).session(session).param("startAt", "2025-12-14T00:00:00Z"))
                .andExpect(status().isBadRequest());
        mvc.perform(post(PATH).session(session).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(delete(PATH).session(session).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(get(RECOMMENDATION_RUN, 4002)).andExpect(status().isUnauthorized());
        mvc.perform(get(RECOMMENDATION_RUN, 4002).with(user("viewer").roles("VIEWER")))
                .andExpect(status().isForbidden());
        mvc.perform(get(RECOMMENDATION_RUN, 4002).session(session).param("userId", "20"))
                .andExpect(status().isBadRequest());
        mvc.perform(get(RECOMMENDATION_RUN, "9223372036854775808").session(session))
                .andExpect(status().isBadRequest());
        mvc.perform(get(RECOMMENDATION_RUN, 4006).session(session)).andExpect(status().isNotFound());
        mvc.perform(post(RECOMMENDATION_RUN, 4002).session(session).with(csrf()))
                .andExpect(status().isForbidden());
        mvc.perform(get(PATH).session(adminSession(mvc, "fixture-pnl")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
    }

    @Test void opensAnOwnedRunOutsideTheRecentTwentyWithoutMixingAnotherUsersStages() throws Exception {
        var response = mvc.perform(get(ALERT_RUN, 9102).session(adminSession(mvc)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scope.userId").value("1"))
                .andExpect(jsonPath("$.alert.id").value("9102"))
                .andExpect(jsonPath("$.alert.message").value("Fixture analysis failure"))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].pipelineRunId").value("older-19"))
                .andExpect(jsonPath("$.items[0].firstStartedAt").value("2025-12-13T00:00:00Z"))
                .andExpect(jsonPath("$.items[0].records.length()").value(1))
                .andExpect(jsonPath("$.items[0].records[0].stage").value("ACCOUNT_SNAPSHOT"))
                .andExpect(jsonPath("$.items[0].records[0].status").value("FAILED"))
                .andExpect(jsonPath("$.items[0].records[0].finishedAt").value("2025-12-13T00:00:00Z"))
                .andExpect(jsonPath("$.items[0].failureAlerts.length()").value(1))
                .andExpect(jsonPath("$.items[0].failureAlerts[0].id").value("9102"))
                .andReturn().getResponse().getContentAsString();
        assertThat(response).doesNotContain("errorMessage", "private-history-fixture", "MARKET_UNIVERSE",
                "Fixture resolved order alert", "Fixture unassigned alert", "Fixture analysis with an order reference");
    }

    @Test void returnsTheAlertEvenWithMissingOrOutOfScopeRunRecords() throws Exception {
        mvc.perform(get(ALERT_RUN, 9105).session(adminSession(mvc)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty())
                .andExpect(jsonPath("$.alert.id").value("9105"))
                .andExpect(jsonPath("$.alert.message").value("Fixture failure without a linked run"));
        mvc.perform(get(ALERT_RUN, 9106).session(adminSession(mvc, "fixture-pnl")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty())
                .andExpect(jsonPath("$.alert.id").value("9106"))
                .andExpect(jsonPath("$.alert.message").value("Fixture failure without a pipeline ID"));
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
