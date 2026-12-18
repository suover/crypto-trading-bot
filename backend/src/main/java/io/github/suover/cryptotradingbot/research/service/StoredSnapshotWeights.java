package io.github.suover.cryptotradingbot.research.service;

import io.github.suover.cryptotradingbot.research.dto.ResearchResponses.RankingWeightStatus;
import io.github.suover.cryptotradingbot.research.dto.ResearchResponses.SnapshotWeights;
import io.github.suover.cryptotradingbot.research.entity.ReplaySnapshot;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

final class StoredSnapshotWeights {
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS).build();
    private static final List<String> COMPONENTS = List.of("liquidity", "trend_alignment", "momentum",
            "volume_confirmation", "spread", "volatility", "drawdown");

    private StoredSnapshotWeights() {}

    static SnapshotWeights read(ReplaySnapshot snapshot) {
        var unavailable = new SnapshotWeights(snapshot.getId(), snapshot.getCapturedAt(),
                RankingWeightStatus.UNAVAILABLE, null, Map.of());
        String raw = snapshot.getPolicyData();
        if (raw == null || raw.length() > 100_000) return unavailable;
        try {
            JsonNode policy = JSON.readTree(raw);
            String mode = text(policy.path("market_universe").path("mode"));
            if ("STATIC".equals(mode)) {
                return new SnapshotWeights(snapshot.getId(), snapshot.getCapturedAt(),
                        RankingWeightStatus.NOT_APPLIED, null, Map.of());
            }
            if (!"DYNAMIC".equals(mode)) return unavailable;
            JsonNode ranking = policy.path("ranking");
            String name = text(ranking.path("policy_name"));
            if (name == null || !name.matches("[A-Za-z_][A-Za-z0-9_]{0,127}")) return unavailable;
            var weights = new HashMap<String, String>();
            for (String component : COMPONENTS) {
                String weight = ratio(ranking.path("weights").path(component));
                if (weight == null) return unavailable;
                weights.put(component, weight);
            }
            return new SnapshotWeights(snapshot.getId(), snapshot.getCapturedAt(),
                    RankingWeightStatus.AVAILABLE, name, Map.copyOf(weights));
        } catch (JacksonException | NumberFormatException invalid) {
            return unavailable;
        }
    }

    private static String text(JsonNode node) {
        return node.isString() ? node.asString() : null;
    }

    private static String ratio(JsonNode node) {
        String raw = node.isNumber() ? node.decimalValue().toString() : text(node);
        if (raw == null || raw.length() > 128 || !raw.matches("-?\\d+(\\.\\d+)?([eE][+-]?\\d+)?")) return null;
        BigDecimal value = new BigDecimal(raw);
        if (value.signum() < 0 || value.compareTo(BigDecimal.ONE) > 0
                || value.precision() > 80 || Math.abs((long) value.scale()) > 100) return null;
        return value.stripTrailingZeros().toPlainString();
    }
}
