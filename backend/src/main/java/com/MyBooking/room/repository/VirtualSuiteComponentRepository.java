package com.MyBooking.room.repository;

import com.MyBooking.room.domain.VirtualSuiteComponent;
import com.MyBooking.room.domain.VirtualSuiteComponentId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public interface VirtualSuiteComponentRepository
        extends JpaRepository<VirtualSuiteComponent, VirtualSuiteComponentId> {

    List<VirtualSuiteComponent> findByIdVirtualSuiteId(Long virtualSuiteId);

    List<VirtualSuiteComponent> findByIdVirtualSuiteIdIn(Collection<Long> virtualSuiteIds);

    List<VirtualSuiteComponent> findByIdRoomId(Long roomId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM VirtualSuiteComponent c WHERE c.id.virtualSuiteId = :virtualSuiteId")
    void deleteByVirtualSuiteId(@Param("virtualSuiteId") Long virtualSuiteId);
}
