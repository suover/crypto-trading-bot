package io.github.suover.cryptotradingbot.portfolio.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

@Entity
@Table(name = "bot_inventory_lots")
@Immutable
public class InventoryLotRecord {
    @Id private Long id;
    @Column(name = "source_buy_order_log_id") private Long sourceBuyOrderLogId;
    @Column(name = "user_id") private Long userId;
    @Column private String exchange;
    @Column private String market;
    @Column(name = "opened_at") private Instant openedAt;

    protected InventoryLotRecord() {}
}
