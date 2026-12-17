package io.github.suover.cryptotradingbot.portfolio.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.github.suover.cryptotradingbot.portfolio.entity.AccountActivitySyncRecord;
import io.github.suover.cryptotradingbot.portfolio.service.PortfolioHistoryService.SyncFailureReason;
import io.github.suover.cryptotradingbot.portfolio.service.PortfolioHistoryService.SyncState;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class SyncFailureReasonTest {
    @ParameterizedTest
    @CsvSource({
            "ReadTimeout, TIMEOUT",
            "ConnectTimeout, TIMEOUT",
            "ConnectError, CONNECTION_FAILED",
            "InvalidResponse, INVALID_UPBIT_RESPONSE",
            "AccountActivityNormalizationError, INVALID_ACTIVITY_DATA",
            "AccountActivityCoverageError, INCOMPLETE_COVERAGE",
            "HTTPStatusError, UPBIT_HTTP_ERROR",
            "OUT_OF_SCOPE,",
            "provider_error_with_unrecognized_text,",
            ","
    })
    void mapsOnlyExplicitlyKnownCodes(String code, SyncFailureReason expected) {
        var row = mock(AccountActivitySyncRecord.class);
        when(row.getSyncStatus()).thenReturn("FAILED");
        when(row.getLastSafeErrorCode()).thenReturn(code);
        assertThat(SyncState.from(row).failureReason()).isEqualTo(expected);
    }

    @ParameterizedTest
    @ValueSource(strings = {"COMPLETE", "OUT_OF_SCOPE", "NEVER_SYNCED"})
    void ignoresFailureCodesForOtherStates(String status) {
        var row = mock(AccountActivitySyncRecord.class);
        when(row.getSyncStatus()).thenReturn(status);
        when(row.getLastSafeErrorCode()).thenReturn("ReadTimeout");
        assertThat(SyncState.from(row).failureReason()).isNull();
    }
}
