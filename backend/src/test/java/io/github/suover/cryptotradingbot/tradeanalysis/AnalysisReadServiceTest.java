package io.github.suover.cryptotradingbot.tradeanalysis;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.github.suover.cryptotradingbot.global.security.CurrentTradingScope;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Outcome;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Outcomes;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.PendingHorizon;
import io.github.suover.cryptotradingbot.tradeanalysis.entity.OutcomeRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.entity.RecommendationRecord;
import io.github.suover.cryptotradingbot.tradeanalysis.repository.AnalysisReadRepository;
import io.github.suover.cryptotradingbot.tradeanalysis.service.AnalysisReadService;
import io.github.suover.cryptotradingbot.tradeanalysis.service.StoredFeatureProjection;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class AnalysisReadServiceTest {
    private static final long RECOMMENDATION_ID = 284;
    private static final Instant RECOMMENDED_AT = Instant.parse("2026-12-18T06:00:20.076915Z");
    private final CurrentTradingScope tradingScope = mock(CurrentTradingScope.class);
    private final AnalysisReadRepository repository = mock(AnalysisReadRepository.class);
    private final CurrentTradingScope.Scope scope = new CurrentTradingScope.Scope(1, "UPBIT", "KRW");

    @Test
    void missingHorizonIsPendingOnlyBeforeTheExactTargetInstant() {
        var oneHour = new PendingHorizon(60, RECOMMENDED_AT.plus(1, ChronoUnit.HOURS));
        var fourHours = new PendingHorizon(240, RECOMMENDED_AT.plus(4, ChronoUnit.HOURS));
        var oneDay = new PendingHorizon(1440, RECOMMENDED_AT.plus(1, ChronoUnit.DAYS));
        assertThat(outcomesAt(oneHour.targetAt().minusNanos(1), List.of()).pendingHorizons())
                .containsExactly(oneHour, fourHours, oneDay);
        assertThat(outcomesAt(oneHour.targetAt(), List.of()).pendingHorizons())
                .containsExactly(fourHours, oneDay);
        assertThat(outcomesAt(oneDay.targetAt().plusNanos(1), List.of()).pendingHorizons()).isEmpty();
    }

    @Test
    void recordedOutcomesKeepTheirStatusAndOnlyKnownPartialReasons() {
        var complete = outcome(60, "COMPLETE", "UNSUPPORTED_EXCHANGE");
        when(complete.getMarketReturnPercentage()).thenReturn(new BigDecimal("-2.000000000001"));
        when(complete.getDirectionalResult()).thenReturn("WIN");
        var partial = outcome(240, "PARTIAL", "EXACT_CANDIDATE_UNAVAILABLE");
        var unknown = outcome(1440, "PARTIAL", "private stored diagnostic");

        var result = outcomesAt(RECOMMENDED_AT, List.of(complete, partial, unknown));

        assertThat(result.pendingHorizons()).isEmpty();
        assertThat(result.items()).extracting(Outcome::evaluationStatus)
                .containsExactly("COMPLETE", "PARTIAL", "PARTIAL");
        assertThat(result.items()).extracting(Outcome::reasonCode)
                .containsExactly(null, "EXACT_CANDIDATE_UNAVAILABLE", null);
        assertThat(result.items().getFirst().marketReturnPercentage()).isEqualTo("-2.000000000001");
        assertThat(result.items().getFirst().directionalResult()).isEqualTo("WIN");
    }

    private Outcomes outcomesAt(Instant now, List<OutcomeRecord> rows) {
        var recommendation = mock(RecommendationRecord.class);
        when(recommendation.getCreatedAt()).thenReturn(RECOMMENDED_AT);
        when(tradingScope.resolve()).thenReturn(scope);
        when(repository.recommendation(scope, RECOMMENDATION_ID)).thenReturn(Optional.of(recommendation));
        when(repository.outcomes(scope, recommendation)).thenReturn(rows);
        var service = new AnalysisReadService(repository, tradingScope, mock(StoredFeatureProjection.class),
                Clock.fixed(now, ZoneOffset.UTC));
        return service.outcomes(RECOMMENDATION_ID);
    }

    private static OutcomeRecord outcome(int minutes, String status, String reason) {
        var row = mock(OutcomeRecord.class);
        when(row.getHorizonMinutes()).thenReturn(minutes);
        when(row.getEvaluationStatus()).thenReturn(status);
        when(row.getSafeReason()).thenReturn(reason);
        return row;
    }
}
