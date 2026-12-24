package com.MyBooking.loyalty.controller;

import com.MyBooking.loyalty.domain.LoyaltyTxType;
import com.MyBooking.loyalty.dto.EarnPointsRequestDto;
import com.MyBooking.loyalty.dto.LoyaltyAccountResponseDto;
import com.MyBooking.loyalty.dto.LoyaltyStatisticsDto;
import com.MyBooking.loyalty.dto.LoyaltyTransactionResponseDto;
import com.MyBooking.loyalty.dto.RedeemPointsRequestDto;
import com.MyBooking.loyalty.service.LoyaltyService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * IDP-T09 (ADR-0021): Admin loyalty management controller using RFC 9562 UUIDv7 identifiers.
 */
@RestController
@RequestMapping("/api/admin/loyalty")
public class AdminLoyaltyController {

    private final LoyaltyService loyaltyService;

    @Autowired
    public AdminLoyaltyController(LoyaltyService loyaltyService) {
        this.loyaltyService = loyaltyService;
    }

    @GetMapping("/accounts")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminLoyalty(authentication)")
    public ResponseEntity<Page<LoyaltyAccountResponseDto>> getAllLoyaltyAccounts(Pageable pageable) {
        return ResponseEntity.ok(loyaltyService.getAllLoyaltyAccountsAsDto(pageable));
    }

    @GetMapping("/accounts/{accountPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminLoyalty(authentication)")
    public ResponseEntity<LoyaltyAccountResponseDto> getLoyaltyAccountByPublicId(@PathVariable UUID accountPublicId) {
        return ResponseEntity.ok(loyaltyService.getLoyaltyAccountByPublicIdAsDto(accountPublicId));
    }

    @GetMapping("/accounts/user/{userPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminLoyalty(authentication)")
    public ResponseEntity<LoyaltyAccountResponseDto> getLoyaltyAccountByUserPublicId(@PathVariable UUID userPublicId) {
        return ResponseEntity.ok(loyaltyService.getLoyaltyAccountByUserPublicIdAsDto(userPublicId));
    }

    @DeleteMapping("/accounts/{accountPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePricingAndLoyalty(authentication)")
    public ResponseEntity<Void> deleteLoyaltyAccount(@PathVariable UUID accountPublicId) {
        loyaltyService.deleteLoyaltyAccountByPublicId(accountPublicId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/accounts/high-balance")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminLoyalty(authentication)")
    public ResponseEntity<Page<LoyaltyAccountResponseDto>> getAccountsWithHighBalance(
            @RequestParam(defaultValue = "1000") Integer threshold,
            Pageable pageable) {
        return ResponseEntity.ok(loyaltyService.getAccountsWithHighBalanceAsDto(threshold, pageable));
    }

    @GetMapping("/accounts/zero-balance")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminLoyalty(authentication)")
    public ResponseEntity<Page<LoyaltyAccountResponseDto>> getAccountsWithZeroBalance(Pageable pageable) {
        return ResponseEntity.ok(loyaltyService.getAccountsWithZeroBalanceAsDto(pageable));
    }

    @GetMapping("/transactions")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminLoyalty(authentication)")
    public ResponseEntity<Page<LoyaltyTransactionResponseDto>> getAllTransactions(Pageable pageable) {
        return ResponseEntity.ok(loyaltyService.getAllTransactionsAsDto(pageable));
    }

    @GetMapping("/transactions/user/{userPublicId}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminLoyalty(authentication)")
    public ResponseEntity<Page<LoyaltyTransactionResponseDto>> getTransactionsByUserPublicId(
            @PathVariable UUID userPublicId,
            Pageable pageable) {
        return ResponseEntity.ok(loyaltyService.getTransactionsByUserPublicIdAsDto(userPublicId, pageable));
    }

    @GetMapping("/transactions/high-value")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminLoyalty(authentication)")
    public ResponseEntity<Page<LoyaltyTransactionResponseDto>> getHighValueTransactions(
            @RequestParam(defaultValue = "1000") Integer threshold,
            Pageable pageable) {
        return ResponseEntity.ok(loyaltyService.getHighValueTransactionsAsDto(threshold, pageable));
    }

    @GetMapping("/transactions/type/{type}")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminLoyalty(authentication)")
    public ResponseEntity<Page<LoyaltyTransactionResponseDto>> getTransactionsByType(
            @PathVariable LoyaltyTxType type,
            Pageable pageable) {
        return ResponseEntity.ok(loyaltyService.getTransactionsByTypeAsDto(type, pageable));
    }

    @PostMapping("/earn-points")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePricingAndLoyalty(authentication)")
    public ResponseEntity<LoyaltyTransactionResponseDto> earnPoints(@Valid @RequestBody EarnPointsRequestDto request) {
        LoyaltyTransactionResponseDto response = loyaltyService.earnPointsByPublicIdAsDto(
            request.getUserPublicId(), request.getAmount(), request.getReason(), request.getReservationPublicId());
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PostMapping("/redeem-points")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canManagePricingAndLoyalty(authentication)")
    public ResponseEntity<LoyaltyTransactionResponseDto> redeemPoints(@Valid @RequestBody RedeemPointsRequestDto request) {
        LoyaltyTransactionResponseDto response = loyaltyService.redeemPointsByUserPublicIdAsDto(
            request.getUserPublicId(), request.getPoints(), request.getReason());
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping("/statistics")
    @PreAuthorize("hasRole('ADMIN') or @hotelSecurity.canViewAdminLoyalty(authentication)")
    public ResponseEntity<LoyaltyStatisticsDto> getLoyaltyStatistics() {
        return ResponseEntity.ok(loyaltyService.getLoyaltyStatisticsAsDto());
    }
}
