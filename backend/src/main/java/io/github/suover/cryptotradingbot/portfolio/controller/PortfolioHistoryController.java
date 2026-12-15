package io.github.suover.cryptotradingbot.portfolio.controller;

import io.github.suover.cryptotradingbot.portfolio.service.PortfolioHistoryService;
import io.github.suover.cryptotradingbot.portfolio.service.PortfolioHistoryService.FillsPage;
import io.github.suover.cryptotradingbot.portfolio.service.PortfolioHistoryService.FifoMatchesPage;
import io.github.suover.cryptotradingbot.portfolio.service.PortfolioHistoryService.RealizedSell;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisQuery.Pagination;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Order;
import io.github.suover.cryptotradingbot.tradeanalysis.dto.AnalysisResponses.Page;
import io.github.suover.cryptotradingbot.portfolio.service.PortfolioHistoryService.Activity;
import io.github.suover.cryptotradingbot.portfolio.service.PortfolioHistoryService.ActivitySyncStatus;
import java.util.Set;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/portfolio")
public class PortfolioHistoryController {
    private final PortfolioHistoryService history;

    public PortfolioHistoryController(PortfolioHistoryService history) {
        this.history = history;
    }

    @GetMapping("/activities/sync-status")
    public ActivitySyncStatus activitySyncStatus(@RequestParam MultiValueMap<String, String> params) {
        if (!params.isEmpty()) throw new IllegalArgumentException("No parameters supported");
        return history.activitySyncStatus();
    }

    @GetMapping("/activities")
    public Page<Activity> activities(@RequestParam MultiValueMap<String, String> params) {
        var pagination = pagination(params, Set.of("type", "page", "size"));
        String type = params.getFirst("type");
        if (type != null && !Set.of("ORDER", "DEPOSIT", "WITHDRAWAL").contains(type))
            throw new IllegalArgumentException("Unsupported activity type");
        return history.activities(type, pagination);
    }

    @GetMapping("/orders")
    public Page<Order> orders(@RequestParam MultiValueMap<String, String> params) {
        if (params.containsKey("orderId")) return history.orderById(lookupOrderId(params));
        return history.orders(pagination(params));
    }

    @GetMapping("/orders/{id}/fills")
    public FillsPage fills(@PathVariable String id, @RequestParam MultiValueMap<String, String> params) {
        return history.fills(parseOrderId(id), pagination(params));
    }

    @GetMapping("/realized-pnl")
    public Page<RealizedSell> realizedSells(@RequestParam MultiValueMap<String, String> params) {
        if (params.containsKey("orderId")) return history.realizedSellByOrderId(lookupOrderId(params));
        return history.realizedSells(pagination(params));
    }

    @GetMapping("/realized-pnl/{id}/fifo-matches")
    public FifoMatchesPage fifoMatches(@PathVariable String id, @RequestParam MultiValueMap<String, String> params) {
        return history.fifoMatches(parseOrderId(id), pagination(params));
    }

    private static long lookupOrderId(MultiValueMap<String, String> params) {
        if (params.size() != 1 || params.get("orderId").size() != 1)
            throw new IllegalArgumentException("Expected only one orderId");
        return parseOrderId(params.getFirst("orderId"));
    }

    private static long parseOrderId(String id) {
        if (id == null || !id.matches("[1-9][0-9]{0,18}")) throw new IllegalArgumentException("Invalid order ID");
        return Long.parseLong(id);
    }

    private static Pagination pagination(MultiValueMap<String, String> params) {
        return pagination(params, Set.of("page", "size"));
    }

    private static Pagination pagination(MultiValueMap<String, String> params, Set<String> allowed) {
        if (!allowed.containsAll(params.keySet())
                || params.values().stream().anyMatch(values -> values.size() != 1)) {
            throw new IllegalArgumentException("Unsupported or repeated parameter");
        }
        int page = params.containsKey("page") ? Integer.parseInt(params.getFirst("page")) : 0;
        int size = params.containsKey("size") ? Integer.parseInt(params.getFirst("size")) : 20;
        return new Pagination(page, size);
    }
}
