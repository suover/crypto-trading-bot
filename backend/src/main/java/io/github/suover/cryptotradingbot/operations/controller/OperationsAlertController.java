package io.github.suover.cryptotradingbot.operations.controller;

import io.github.suover.cryptotradingbot.operations.OperationsDateRange;
import io.github.suover.cryptotradingbot.operations.service.OperationsAlertService;
import io.github.suover.cryptotradingbot.operations.service.OperationsAlertService.Alert;
import io.github.suover.cryptotradingbot.operations.service.OperationsAlertService.AlertType;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisQuery.Pagination;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Page;
import java.util.Set;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class OperationsAlertController {
    private final OperationsAlertService alerts;

    public OperationsAlertController(OperationsAlertService alerts) {
        this.alerts = alerts;
    }

    @GetMapping("/api/v1/operations/alerts")
    public Page<Alert> alerts(@RequestParam MultiValueMap<String, String> params) {
        if (!Set.of("page", "size", "from", "to", "type").containsAll(params.keySet())
                || params.values().stream().anyMatch(values -> values.size() != 1)) {
            throw new IllegalArgumentException("Unsupported or repeated parameter");
        }
        int page = params.containsKey("page") ? Integer.parseInt(params.getFirst("page")) : 0;
        int size = params.containsKey("size") ? Integer.parseInt(params.getFirst("size")) : 20;
        var dates = OperationsDateRange.parse(params.getFirst("from"), params.getFirst("to"));
        String type = params.getFirst("type");
        return alerts.alerts(new Pagination(page, size), dates, type == null ? null : AlertType.valueOf(type));
    }
}
