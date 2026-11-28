package io.github.suover.cryptotradingbot.operations.controller;

import io.github.suover.cryptotradingbot.operations.service.AnalysisRunHistoryService;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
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
}
