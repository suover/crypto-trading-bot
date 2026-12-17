package io.github.suover.cryptotradingbot.operations.controller;

import io.github.suover.cryptotradingbot.global.exception.ApiError;
import io.github.suover.cryptotradingbot.operations.service.AnalysisRunHistoryService;
import org.springframework.http.ResponseEntity;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AnalysisRunHistoryController {
    private final AnalysisRunHistoryService history;

    public AnalysisRunHistoryController(AnalysisRunHistoryService history) {
        this.history = history;
    }

    @GetMapping("/api/v1/operations/analysis-runs")
    public AnalysisRunHistoryService.History recent(@RequestParam MultiValueMap<String, String> params) {
        if (!params.isEmpty()) throw new IllegalArgumentException("No parameters supported");
        return history.recent();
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
