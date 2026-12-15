package com.MyBooking.employee.repository;

import com.MyBooking.employee.domain.EmployeePropertyAssignment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.Set;

@Repository
public interface EmployeePropertyAssignmentRepository extends JpaRepository<EmployeePropertyAssignment, Long> {

    List<EmployeePropertyAssignment> findByUserId(Long userId);

    List<EmployeePropertyAssignment> findByPropertyId(Long propertyId);

    Optional<EmployeePropertyAssignment> findByUserIdAndPropertyId(Long userId, Long propertyId);

    boolean existsByUserIdAndPropertyId(Long userId, Long propertyId);

    @Query("SELECT a.propertyId FROM EmployeePropertyAssignment a WHERE a.userId = :userId")
    Set<Long> findPropertyIdsByUserId(@Param("userId") Long userId);

    void deleteByUserIdAndPropertyId(Long userId, Long propertyId);
}
