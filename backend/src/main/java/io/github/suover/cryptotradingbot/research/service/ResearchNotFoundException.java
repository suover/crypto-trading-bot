package io.github.suover.cryptotradingbot.research.service;

public final class ResearchNotFoundException extends RuntimeException {
    public ResearchNotFoundException() { this("Research candidate not found"); }
    public ResearchNotFoundException(String message) { super(message); }
}
