package com.MyBooking.room.adapter;

import com.MyBooking.common.port.ReservationLookupPort;
import com.MyBooking.common.port.RoomInventoryPort;
import com.MyBooking.room.domain.Room;
import com.MyBooking.room.domain.RoomStatus;
import com.MyBooking.room.domain.VirtualSuite;
import com.MyBooking.room.domain.VirtualSuiteComponent;
import com.MyBooking.room.repository.RoomRepository;
import com.MyBooking.room.repository.VirtualSuiteComponentRepository;
import com.MyBooking.room.repository.VirtualSuiteRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Component
public class RoomInventoryPortAdapter implements RoomInventoryPort {

    private final RoomRepository roomRepository;
    private VirtualSuiteRepository virtualSuiteRepository;
    private VirtualSuiteComponentRepository virtualSuiteComponentRepository;
    private ReservationLookupPort reservationLookupPort;

    public RoomInventoryPortAdapter(RoomRepository roomRepository) {
        this.roomRepository = roomRepository;
    }

    @Autowired(required = false)
    public void setVirtualSuiteSupport(
            VirtualSuiteRepository virtualSuiteRepository,
            VirtualSuiteComponentRepository virtualSuiteComponentRepository,
            ReservationLookupPort reservationLookupPort
    ) {
        this.virtualSuiteRepository = virtualSuiteRepository;
        this.virtualSuiteComponentRepository = virtualSuiteComponentRepository;
        this.reservationLookupPort = reservationLookupPort;
    }

    @Override
    public Optional<Room> findById(Long id) {
        return roomRepository.findById(id);
    }

    @Override
    public Optional<Room> findByIdForUpdate(Long id) {
        return roomRepository.findByIdForUpdate(id);
    }

    @Override
    public List<Room> findAllByIdsForUpdateOrdered(Collection<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        return roomRepository.findAllByIdsForUpdateOrdered(ids);
    }

    @Override
    public Optional<Room> findByPublicId(UUID publicId) {
        return roomRepository.findByPublicId(publicId);
    }

    @Override
    public List<Room> findAvailableRooms(LocalDate checkIn, LocalDate checkOut, Integer numberOfGuests) {
        return roomRepository.findAvailableRooms(checkIn, checkOut, numberOfGuests);
    }

    @Override
    public boolean isVirtualSuiteAvailable(UUID virtualSuitePublicId, LocalDate checkIn, LocalDate checkOut) {
        if (virtualSuitePublicId == null || checkIn == null || checkOut == null || !checkOut.isAfter(checkIn)) {
            return false;
        }
        if (virtualSuiteRepository == null || virtualSuiteComponentRepository == null || reservationLookupPort == null) {
            return false;
        }
        Optional<VirtualSuite> suiteOpt = virtualSuiteRepository.findByPublicId(virtualSuitePublicId);
        if (suiteOpt.isEmpty() || !suiteOpt.get().isActive()) {
            return false;
        }
        List<Long> roomIds = virtualSuiteComponentRepository.findByIdVirtualSuiteId(suiteOpt.get().getId()).stream()
                .map(VirtualSuiteComponent::getRoomId)
                .sorted()
                .toList();
        if (roomIds.size() < 2) {
            return false;
        }
        List<Room> rooms = roomRepository.findAllById(roomIds);
        if (rooms.size() != roomIds.size()) {
            return false;
        }
        for (Room room : rooms) {
            if (room.getStatus() == RoomStatus.OUT_OF_SERVICE) {
                return false;
            }
        }
        Set<Long> conflicts = reservationLookupPort.findConflictingRoomIds(roomIds, checkIn, checkOut);
        return conflicts.isEmpty();
    }
}
