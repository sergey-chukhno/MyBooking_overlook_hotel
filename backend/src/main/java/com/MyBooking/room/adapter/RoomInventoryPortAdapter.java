package com.MyBooking.room.adapter;

import com.MyBooking.common.port.RoomInventoryPort;
import com.MyBooking.room.domain.Room;
import com.MyBooking.room.repository.RoomRepository;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Component
public class RoomInventoryPortAdapter implements RoomInventoryPort {

    private final RoomRepository roomRepository;

    public RoomInventoryPortAdapter(RoomRepository roomRepository) {
        this.roomRepository = roomRepository;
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
    public Optional<Room> findByPublicId(UUID publicId) {
        return roomRepository.findByPublicId(publicId);
    }

    @Override
    public List<Room> findAvailableRooms(LocalDate checkIn, LocalDate checkOut, Integer numberOfGuests) {
        return roomRepository.findAvailableRooms(checkIn, checkOut, numberOfGuests);
    }
}
