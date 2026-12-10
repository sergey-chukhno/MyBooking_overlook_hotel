package com.MyBooking.loyalty.adapter;

import com.MyBooking.auth.domain.User;
import com.MyBooking.common.port.LoyaltyAccountPort;
import com.MyBooking.loyalty.domain.LoyaltyAccount;
import com.MyBooking.loyalty.repository.LoyaltyAccountRepository;
import org.springframework.stereotype.Component;

@Component
public class LoyaltyAccountPortAdapter implements LoyaltyAccountPort {

    private final LoyaltyAccountRepository loyaltyAccountRepository;

    public LoyaltyAccountPortAdapter(LoyaltyAccountRepository loyaltyAccountRepository) {
        this.loyaltyAccountRepository = loyaltyAccountRepository;
    }

    @Override
    public void ensureLoyaltyAccountExists(User user) {
        if (loyaltyAccountRepository.findByUserId(user.getId()).isEmpty()) {
            loyaltyAccountRepository.saveAndFlush(new LoyaltyAccount(user, 0));
        }
    }
}
