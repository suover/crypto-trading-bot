package io.github.suover.cryptotradingbot.research.service;

import io.github.suover.cryptotradingbot.research.dto.ResearchResponses.GateCheck;
import io.github.suover.cryptotradingbot.research.dto.ResearchResponses.GateEvidence;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Set;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

final class StoredGateProjection {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Set<String> GATE_STATUSES = Set.of(
            "ELIGIBLE_FOR_REVIEW", "INSUFFICIENT_DATA", "NOT_ELIGIBLE", "INVALID_PROMOTION_DATA");
    private static final Set<String> CHECK_STATUSES = Set.of("PASS", "FAIL", "INSUFFICIENT", "INVALID");
    private static final Set<String> COMPARATORS = Set.of(">=", ">", "<=", "<", "==");

    private StoredGateProjection() {}

    static GateEvidence read(String source, String status, Instant evaluatedAt, String policyVersion,
                             Long ceiling, String raw) {
        if (status == null || !GATE_STATUSES.contains(status) || evaluatedAt == null || ceiling == null
                || ceiling < 0 || policyVersion == null || !policyVersion.matches("[A-Za-z0-9_.-]{1,50}")
                || raw == null || raw.length() > 100_000) return null;
        try {
            JsonNode root = JSON.readTree(raw);
            if (!root.isArray() || root.size() > 256) return null;
            var checks = new ArrayList<GateCheck>();
            for (JsonNode node : root) {
                String checkId = string(node.get("check_id"));
                String verdict = string(node.get("status"));
                if (checkId == null || !checkId.matches("[A-Z][A-Z0-9_]{0,79}")
                        || verdict == null || !CHECK_STATUSES.contains(verdict)) return null;
                JsonNode horizon = node.get("horizon_minutes");
                if (horizon != null && !horizon.isNull()
                        && (!horizon.isIntegralNumber() || !horizon.canConvertToInt() || horizon.intValue() <= 0)) {
                    return null;
                }
                String comparator = string(node.get("comparator"));
                if (comparator != null && !COMPARATORS.contains(comparator)) return null;
                checks.add(new GateCheck(checkId, verdict,
                        horizon == null || horizon.isNull() ? null : horizon.intValue(),
                        decimal(node.get("observed_value")), comparator, decimal(node.get("threshold_value"))));
            }
            return new GateEvidence(source, status, evaluatedAt, policyVersion, ceiling, checks);
        } catch (RuntimeException invalid) {
            return null;
        }
    }

    private static String string(JsonNode node) {
        return node != null && node.isString() ? node.asString() : null;
    }

    private static String decimal(JsonNode node) {
        String text = string(node);
        if (text == null || text.length() > 128 || !text.matches("-?\\d+(\\.\\d+)?([eE][+-]?\\d+)?")) return null;
        try {
            BigDecimal value = new BigDecimal(text);
            return value.precision() <= 80 && Math.abs((long) value.scale()) <= 100 ? value.toPlainString() : null;
        } catch (NumberFormatException invalid) {
            return null;
        }
    }
}
