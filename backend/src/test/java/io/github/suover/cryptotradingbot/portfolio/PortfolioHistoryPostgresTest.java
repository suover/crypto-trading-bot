package io.github.suover.cryptotradingbot.portfolio;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import io.github.suover.cryptotradingbot.support.PostgresFixtureTest;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

class PortfolioHistoryPostgresTest extends PostgresFixtureTest {
    private static final String ORDERS = "/api/v1/portfolio/orders";
    private static final String PNL = "/api/v1/portfolio/realized-pnl";
    private static final String FIFO = PNL + "/{id}/fifo-matches";
    private static final String ACTIVITIES = "/api/v1/portfolio/activities";
    @Autowired MockMvc mvc;

    @Test void historyUsesStablePagesOfOwnedOrdersAndSeparatesRequestedAndExecutedValues() throws Exception {
        var session = adminSession(mvc, "fixture-other");
        mvc.perform(get(ORDERS).session(session).param("size", "2"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.scope.userId").value("20"))
                .andExpect(jsonPath("$.totalElements").value(3)).andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.items[0].id").value("9703"))
                .andExpect(jsonPath("$.items[0].tradingMode").value("MOCK"))
                .andExpect(jsonPath("$.items[1].status").value("LIVE_UNKNOWN"))
                .andExpect(jsonPath("$.items[1].executedFundsKrw").value(nullValue()));
        var body = mvc.perform(get(ORDERS).session(session).param("page", "1").param("size", "2"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].id").value("9701"))
                .andExpect(jsonPath("$.items[0].recommendationId").value("5001"))
                .andExpect(jsonPath("$.items[0].status").value("LIVE_EXECUTED_CANCELLED"))
                .andExpect(jsonPath("$.items[0].quantity").value("2.0000000000"))
                .andExpect(jsonPath("$.items[0].executedQuantity").value("1.0000000000"))
                .andExpect(jsonPath("$.items[0].executedFundsKrw").value("1500.0000000000"))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("rawResponse", "exchangeOrderId", "errorMessage", "fixture-private");
        mvc.perform(get(ORDERS).session(adminSession(mvc)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
    }

    @Test void fillsAreBoundToVerifiedParentAndExposeOnlyRecordedExecutionData() throws Exception {
        var session = adminSession(mvc, "fixture-other");
        var body = mvc.perform(get(ORDERS + "/9701/fills").session(session).param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.scope.userId").value("20"))
                .andExpect(jsonPath("$.orderId").value("9701"))
                .andExpect(jsonPath("$.totalElements").value(2)).andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.items[0].id").value("9801"))
                .andExpect(jsonPath("$.items[0].quantity").value("0.2500000000"))
                .andExpect(jsonPath("$.items[0].price").value("1500.0000000000"))
                .andExpect(jsonPath("$.items[0].fundsKrw").value("375.0000000000"))
                .andExpect(jsonPath("$.items[0].recordedAt").value("2026-01-01T00:03:00Z"))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("rawData", "exchangeTradeId", "fee", "filledAt", "fixture-private");
        mvc.perform(get(ORDERS + "/9701/fills").session(session).param("size", "1").param("page", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].id").value("9802"));
        mvc.perform(get(ORDERS + "/9702/fills").session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get(ORDERS + "/9701/fills").session(adminSession(mvc))).andExpect(status().isNotFound());
        // Wrong user, exchange, market, mismatched approval, and nonexistent order are indistinguishable.
        for (long invalid : List.of(9704L, 9705L, 9706L, 9707L, 999999L)) {
            mvc.perform(get(ORDERS + "/" + invalid + "/fills").session(session))
                    .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
        }
    }

    private void assertExactLookupRestoresAnOrderAndItsFifoOutsideTheFirstPage(MockHttpSession session)
            throws Exception {
        for (String route : List.of(ORDERS, PNL)) {
            mvc.perform(get(route).session(session).param("size", "1"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].id").value("9713"));
            mvc.perform(get(route).session(session).param("orderId", "9712"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.scope.userId").value("22"))
                    .andExpect(jsonPath("$.page").value(0)).andExpect(jsonPath("$.size").value(1))
                    .andExpect(jsonPath("$.totalElements").value(1)).andExpect(jsonPath("$.totalPages").value(1))
                    .andExpect(jsonPath("$.items.length()").value(1)).andExpect(jsonPath("$.items[0].id").value("9712"));
        }
        mvc.perform(get(ORDERS).session(session).param("orderId", "9712"))
                .andExpect(jsonPath("$.items[0].recommendationId").value("5402"));
        mvc.perform(get(PNL).session(session).param("orderId", "9712"))
                .andExpect(jsonPath("$.items[0].order.recommendationId").value("5402"))
                .andExpect(jsonPath("$.items[0].status").value("PARTIALLY_MATCHED"))
                .andExpect(jsonPath("$.items[0].recognizedRealizedPnlKrw").value("98.0000000000"));
        // An owned buy is a valid order but cannot have a realized SELL detail.
        mvc.perform(get(ORDERS).session(session).param("orderId", "9710")).andExpect(status().isOk());
        mvc.perform(get(PNL).session(session).param("orderId", "9710")).andExpect(status().isNotFound());
    }

    private void assertExactLookupVerifiesOwnershipAndRejectsMalformedOrMixedParameters(MockHttpSession other)
            throws Exception {
        for (String route : List.of(ORDERS, PNL)) {
            for (String id : List.of("9712", "9704", "9705", "9706", "9707", "999999")) {
                mvc.perform(get(route).session(other).param("orderId", id))
                        .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
            }
            for (String id : List.of("", "0", "-1", "01", "9223372036854775808")) {
                mvc.perform(get(route).session(other).param("orderId", id)).andExpect(status().isBadRequest());
            }
            for (String extra : List.of("page", "size", "userId", "orderId")) {
                mvc.perform(get(route).session(other).param("orderId", "9701").param(extra, "1"))
                        .andExpect(status().isBadRequest());
            }
        }
    }

    @Test void bothReadsRequireASessionAndRejectScopeOverridesInvalidPaginationAndWrites() throws Exception {
        var session = adminSession(mvc, "fixture-other");
        for (String path : List.of(ORDERS, ORDERS + "/9701/fills", PNL, ACTIVITIES, ACTIVITIES + "/sync-status")) {
            mvc.perform(get(path)).andExpect(status().isUnauthorized());
            mvc.perform(get(path).with(user("viewer").roles("VIEWER"))).andExpect(status().isForbidden());
            mvc.perform(get(path).session(session).param("userId", "1")).andExpect(status().isBadRequest());
            mvc.perform(get(path).session(session).param("page", "0", "1")).andExpect(status().isBadRequest());
            mvc.perform(get(path).session(session).param("size", "101")).andExpect(status().isBadRequest());
            mvc.perform(get(path).session(session).param("page", "-1")).andExpect(status().isBadRequest());
            mvc.perform(post(path).session(session).with(csrf())).andExpect(status().isForbidden());
            mvc.perform(delete(path).session(session).with(csrf())).andExpect(status().isForbidden());
        }
        for (String invalid : List.of("0", "-2", "orders", "9223372036854775808")) {
            mvc.perform(get(ORDERS + "/" + invalid + "/fills").session(session)).andExpect(status().isBadRequest());
        }
    }

    @Test void fifoEvidenceReturnsOwnedLotsInOrderWithExactAllocationsAndMatchingTotals() throws Exception {
        var session = adminSession(mvc, "fixture-pnl");
        mvc.perform(get(FIFO, 9712).session(session).param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.scope.userId").value("22"))
                .andExpect(jsonPath("$.sell.id").value("9712"))
                .andExpect(jsonPath("$.sell.status").value("PARTIALLY_MATCHED"))
                .andExpect(jsonPath("$.sell.unmatchedQuantity").value("1.0000000000"))
                .andExpect(jsonPath("$.sell.recognizedRealizedPnlKrw").value("98.0000000000"))
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].id").value("9710"))
                .andExpect(jsonPath("$.items[0].buyRecordedAt").value("2026-01-01T00:00:00Z"))
                .andExpect(jsonPath("$.items[0].matchedQuantity").value("0.5000000000"))
                .andExpect(jsonPath("$.items[0].buyCostBasisKrw").value("50.5000000000"))
                .andExpect(jsonPath("$.items[0].sellNetProceedsKrw").value("99.5000000000"))
                .andExpect(jsonPath("$.items[0].sellFeeKrw").value("0.5000000000"))
                .andExpect(jsonPath("$.items[0].realizedPnlKrw").value("49.0000000000"))
                .andExpect(jsonPath("$.items[0].buyLotId").doesNotExist());
        mvc.perform(get(FIFO, 9712).session(session).param("size", "1").param("page", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].id").value("9714"));
        mvc.perform(get(FIFO, 9711).session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sell.status").value("FULLY_MATCHED"))
                .andExpect(jsonPath("$.totalElements").value(1));
        mvc.perform(get(FIFO, 9713).session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sell.status").value("UNMATCHED"))
                .andExpect(jsonPath("$.sell.recognizedRealizedPnlKrw").value(nullValue()))
                .andExpect(jsonPath("$.totalElements").value(0)).andExpect(jsonPath("$.items").isEmpty());
    }

    private void assertFifoEvidenceRejectsForeignOrNonSellOrdersScopeOverridesAndWrites(
            MockHttpSession owner, MockHttpSession other) throws Exception {
        mvc.perform(get(FIFO, 9712)).andExpect(status().isUnauthorized());
        mvc.perform(get(FIFO, 9712).with(user("viewer").roles("VIEWER"))).andExpect(status().isForbidden());
        mvc.perform(get(FIFO, 9712).session(other))
                .andExpect(status().isNotFound());
        mvc.perform(get(FIFO, 9710).session(owner)).andExpect(status().isNotFound());
        mvc.perform(get(FIFO, 9712).session(owner).param("userId", "20")).andExpect(status().isBadRequest());
        mvc.perform(get(FIFO, "01").session(owner)).andExpect(status().isBadRequest());
        mvc.perform(post(FIFO, 9712).session(owner).with(csrf())).andExpect(status().isForbidden());
    }

    private void assertSyncStates(MockHttpSession owner, MockHttpSession other) throws Exception {
        var path = ACTIVITIES + "/sync-status";
        var ownerResponse = mvc.perform(get(path).session(owner))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].sourceType").value("UPBIT_CLOSED_ORDER"))
                .andExpect(jsonPath("$.items[0].status").value("COMPLETE"))
                .andExpect(jsonPath("$.items[0].failureReason").value(nullValue()))
                .andExpect(jsonPath("$.items[1].sourceType").value("UPBIT_DEPOSIT"))
                .andExpect(jsonPath("$.items[1].status").value("FAILED"))
                .andExpect(jsonPath("$.items[1].lastAttemptAt").value("2026-01-01T00:00:00Z"))
                .andExpect(jsonPath("$.items[1].lastSuccessAt").value("2025-12-31T23:00:00Z"))
                .andExpect(jsonPath("$.items[1].failureReason").value("TIMEOUT"))
                .andExpect(jsonPath("$.items[1].lastSafeErrorCode").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        assertThat(ownerResponse).doesNotContain("ReadTimeout", "private-provider-fixture");
        var otherResponse = mvc.perform(get(path).session(other))
                .andExpect(status().isOk()).andExpect(jsonPath("$.scope.userId").value("20"))
                .andExpect(jsonPath("$.items.length()").value(3))
                .andExpect(jsonPath("$.items[0].status").value("FAILED"))
                .andExpect(jsonPath("$.items[0].failureReason").value(nullValue()))
                .andExpect(jsonPath("$.items[1].status").value("NEVER_SYNCED"))
                .andExpect(jsonPath("$.items[1].failureReason").value(nullValue()))
                .andExpect(jsonPath("$.items[2].sourceType").value("UPBIT_WITHDRAWAL"))
                .andExpect(jsonPath("$.items[2].status").value("OUT_OF_SCOPE"))
                .andExpect(jsonPath("$.items[2].lastSuccessAt").value(nullValue()))
                .andExpect(jsonPath("$.items[2].failureReason").value(nullValue()))
                .andReturn().getResponse().getContentAsString();
        assertThat(otherResponse).doesNotContain("private-provider-fixture", "TIMEOUT", "lastSafeErrorCode");
    }

    @Test void accountActivitiesAndSyncStatesAreScopedAndExcludePrivateFields() throws Exception {
        var session = adminSession(mvc);
        var other = adminSession(mvc, "fixture-other");
        assertSyncStates(session, other);
        mvc.perform(get(ACTIVITIES).session(session).param("size", "2"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.items[0].id").value("11003"))
                .andExpect(jsonPath("$.items[0].transferAmount").value("0.0000000001"))
                .andExpect(jsonPath("$.items[0].exchangeActivityId").doesNotExist())
                .andExpect(jsonPath("$.items[0].sourceMetadata").doesNotExist())
                .andExpect(jsonPath("$.items[0].identifier").doesNotExist());
        mvc.perform(get(ACTIVITIES).session(session).param("type", "ORDER").param("size", "1").param("page", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.items[0].id").value("11001"))
                .andExpect(jsonPath("$.items[0].origin").value("EXTERNAL"));
        mvc.perform(get(ACTIVITIES).session(session).param("type", "WITHDRAWAL"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
        mvc.perform(get(ACTIVITIES).session(other))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(28))
                .andExpect(jsonPath("$.items[0].currency").value("XRP"))
                .andExpect(jsonPath("$.items[0].completedAt").value(nullValue()));
        mvc.perform(get(ACTIVITIES).session(session).param("type", "anything")).andExpect(status().isBadRequest());
        mvc.perform(get(ACTIVITIES).session(session).param("type", "ORDER", "DEPOSIT")).andExpect(status().isBadRequest());
        assertOnlyTheExactLiveActivityLinks(session, other);
    }

    private void assertOnlyTheExactLiveActivityLinks(MockHttpSession admin, MockHttpSession owner) throws Exception {
        var response = mvc.perform(get(ACTIVITIES).session(owner).param("type", "ORDER").param("size", "30"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(27))
                .andExpect(jsonPath("$.items[26].id").value("11100"))
                .andExpect(jsonPath("$.items[26].linkedOrderId").value("9701"));
        // Another LIVE record with the same UUID, MOCK, foreign owner, foreign venue,
        // invalid recommendation ownership and no exact match all leave the link absent.
        for (int i = 0; i < 26; i++) {
            response.andExpect(jsonPath("$.items[" + i + "].linkedOrderId").value(nullValue()));
        }
        var body = response.andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("fixture-private-order-", "exchangeOrderId", "exchangeActivityId");
        mvc.perform(get(ACTIVITIES).session(admin).param("type", "ORDER"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].linkedOrderId").value(nullValue()))
                .andExpect(jsonPath("$.items[1].linkedOrderId").value(nullValue()));
    }

    @Test void realizedPnlUsesStoredFifoResultsAndScopedSourceOrders() throws Exception {
        var session = adminSession(mvc, "fixture-pnl");
        assertExactLookupRestoresAnOrderAndItsFifoOutsideTheFirstPage(session);
        mvc.perform(get(PNL).session(session).param("size", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scope.userId").value("22"))
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.items[0].id").value("9713"))
                .andExpect(jsonPath("$.items[0].status").value("UNMATCHED"))
                .andExpect(jsonPath("$.items[0].recognizedRealizedPnlKrw").value(nullValue()))
                .andExpect(jsonPath("$.items[1].order.id").value("9712"))
                .andExpect(jsonPath("$.items[1].order.recommendationId").value("5402"))
                .andExpect(jsonPath("$.items[1].order.side").value("SELL"))
                .andExpect(jsonPath("$.items[1].status").value("PARTIALLY_MATCHED"))
                .andExpect(jsonPath("$.items[1].soldQuantity").value("2.0000000000"))
                .andExpect(jsonPath("$.items[1].matchedQuantity").value("1.0000000000"))
                .andExpect(jsonPath("$.items[1].unmatchedQuantity").value("1.0000000000"))
                .andExpect(jsonPath("$.items[1].recognizedCostBasisKrw").value("101.0000000000"))
                .andExpect(jsonPath("$.items[1].recognizedRealizedPnlKrw").value("98.0000000000"));
        mvc.perform(get(PNL).session(session).param("size", "2").param("page", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].id").value("9711"))
                .andExpect(jsonPath("$.items[0].status").value("FULLY_MATCHED"));
        mvc.perform(get(ORDERS + "/9712/fills").session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].fundsKrw").value("400.0000000000"));
        var other = adminSession(mvc, "fixture-other");
        assertExactLookupVerifiesOwnershipAndRejectsMalformedOrMixedParameters(other);
        assertFifoEvidenceRejectsForeignOrNonSellOrdersScopeOverridesAndWrites(session, other);
        mvc.perform(get(PNL).session(other))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
        mvc.perform(get(ORDERS + "/9712/fills").session(other)).andExpect(status().isNotFound());
    }
}
