package com.MyBooking.room.service;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * P4-W4-T02: Enables Spring scheduling solely for the property-timezone Night Audit
 * stayover rollover job when {@code mybooking.room.night-audit.enabled=true}.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "mybooking.room.night-audit.enabled", havingValue = "true")
public class RoomSchedulingConfig {}
