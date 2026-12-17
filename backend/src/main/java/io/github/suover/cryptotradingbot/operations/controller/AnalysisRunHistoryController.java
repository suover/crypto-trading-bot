package io.github.suover.cryptotradingbot.operations.controller;

import io.github.suover.cryptotradingbot.global.exception.ApiError;
import io.github.suover.cryptotradingbot.operations.service.AnalysisRunHistoryService;
import io.github.suover.cryptotradingbot.operations.service.AnalysisRunHistoryService.RunCursor;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.Set;
import org.springframework.http.ResponseEntity;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AnalysisRunHistoryController {
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private final AnalysisRunHistoryService history;

    public AnalysisRunHistoryController(AnalysisRunHistoryService history) {
        this.history = history;
    }

    @GetMapping("/api/v1/operations/analysis-runs")
    public AnalysisRunHistoryService.HistoryPage analysisRuns(@RequestParam MultiValueMap<String, String> params) {
        if (!Set.of("from", "to", "startAt", "startRunId").containsAll(params.keySet())
                || params.values().stream().anyMatch(values -> values.size() != 1)) {
            throw new IllegalArgumentException("Unsupported or repeated parameter");
        }
        var from = date(params.getFirst("from"));
        var to = date(params.getFirst("to"));
        if (from != null && to != null && from.isAfter(to)) {
            throw new IllegalArgumentException("Invalid date range");
        }
        return history.page(from == null ? null : from.atStartOfDay(SEOUL).toInstant(),
                to == null ? null : to.plusDays(1).atStartOfDay(SEOUL).toInstant(),
                cursor(params.getFirst("startAt"), params.getFirst("startRunId")));
    }

    private static LocalDate date(String value) {
        if (value == null) return null;
        if (value.matches("\\d{4}-\\d{2}-\\d{2}") && !value.startsWith("0000-")) {
            try { return LocalDate.parse(value); }
            catch (DateTimeParseException invalid) { throw new IllegalArgumentException("Invalid date"); }
        }
        throw new IllegalArgumentException("Invalid date");
    }

    private static RunCursor cursor(String startedAt, String pipelineRunId) {
        if (startedAt == null && pipelineRunId == null) return null;
        if (startedAt == null || !startedAt.matches("\\d{4}-\\d{2}-\\d{2}T.{8,19}Z")
                || pipelineRunId == null || pipelineRunId.isBlank() || pipelineRunId.length() > 36) {
            throw new IllegalArgumentException("Invalid cursor");
        }
        try { return new RunCursor(Instant.parse(startedAt), pipelineRunId); }
        catch (DateTimeParseException invalid) { throw new IllegalArgumentException("Invalid cursor"); }
    }

    @GetMapping("/api/v1/operations/alerts/{id}/analysis-run")
    public ResponseEntity<?> forFailureAlert(@PathVariable String id,
                                             @RequestParam MultiValueMap<String, String> params) {
        if (!params.isEmpty() || !id.matches("[1-9]\\d{0,18}")) throw new IllegalArgumentException("Invalid alert request");
        var found = history.forFailureAlert(Long.parseLong(id));
        return found.isPresent() ? ResponseEntity.ok(found.get())
                : ResponseEntity.status(404).body(ApiError.of("NOT_FOUND", "Analysis failure alert not found"));
    }

    @GetMapping("/api/v1/operations/recommendations/{id}/analysis-run")
    public AnalysisRunHistoryService.History forRecommendation(@PathVariable String id,
                                                                @RequestParam MultiValueMap<String, String> params) {
        if (!params.isEmpty() || !id.matches("[1-9]\\d{0,18}")) throw new IllegalArgumentException("Invalid recommendation request");
        return history.forRecommendation(Long.parseLong(id));
    }
}
