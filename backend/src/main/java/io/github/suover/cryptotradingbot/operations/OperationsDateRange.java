package io.github.suover.cryptotradingbot.operations;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;

public record OperationsDateRange(Instant fromInclusive, Instant toExclusive) {
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    public static OperationsDateRange parse(String fromValue, String toValue) {
        var from = date(fromValue);
        var to = date(toValue);
        if (from != null && to != null && from.isAfter(to)) {
            throw new IllegalArgumentException("Invalid date range");
        }
        return new OperationsDateRange(
                from == null ? null : from.atStartOfDay(SEOUL).toInstant(),
                to == null ? null : to.plusDays(1).atStartOfDay(SEOUL).toInstant());
    }

    private static LocalDate date(String value) {
        if (value == null) return null;
        if (value.matches("\\d{4}-\\d{2}-\\d{2}") && !value.startsWith("0000-")) {
            try { return LocalDate.parse(value); }
            catch (DateTimeParseException invalid) { throw new IllegalArgumentException("Invalid date"); }
        }
        throw new IllegalArgumentException("Invalid date");
    }
}
