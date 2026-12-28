package com.MyBooking.room.service;

import com.MyBooking.room.domain.*;
import com.MyBooking.room.repository.*;
import com.MyBooking.auth.domain.User;
import com.MyBooking.auth.domain.Role;
import com.MyBooking.common.port.ReservationLookupPort;
import com.MyBooking.common.port.UserIdentityPort;
import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.ConflictException;
import com.MyBooking.common.exception.NotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RoomServiceTest {

    @Mock
    private RoomRepository roomRepository;
    
    @Mock
    private EquipmentRepository equipmentRepository;
    
    @Mock
    private RoomPhotoRepository roomPhotoRepository;
    
    @Mock
    private RoomStatusUpdateRepository roomStatusUpdateRepository;
    
    @Mock
    private ReservationLookupPort reservationLookupPort;
    
    @Mock
    private UserIdentityPort userIdentityPort;
    
    @InjectMocks
    private RoomService roomService;
    
    private Room testRoom;
    private Equipment testEquipment;
    private RoomPhoto testPhoto;
    private User testUser;
    
    @BeforeEach
    void setUp() {
        // Setup test room
        testRoom = new Room();
        testRoom.setId(1L);
        testRoom.setNumber("101");
        testRoom.setRoomType(RoomType.DELUXE);
        testRoom.setPrice(BigDecimal.valueOf(150.00));
        testRoom.setCurrency("USD");
        testRoom.setCapacity(2);
        testRoom.setDescription("Deluxe room with ocean view");
        testRoom.setStatus(RoomStatus.AVAILABLE);
        
        // Setup test equipment
        testEquipment = new Equipment("TV", EquipmentType.ELECTRONICS, 1, "Samsung", "Smart TV");
        testEquipment.setId(1L);
        testEquipment.setDescription("55-inch Smart TV");
        
        // Setup test photo
        testPhoto = new RoomPhoto("https://example.com/room101.jpg", testRoom, 1, "Deluxe room view");
        testPhoto.setId(1L);
        testPhoto.setIsPrimary(true);
        
        // Setup test user
        testUser = new User();
        testUser.setId(1L);
        testUser.setEmail("admin@hotel.com");
        testUser.setFirstName("Admin");
        testUser.setLastName("User");
        testUser.setRole(Role.ADMIN);
    }

    // ========== ROOM MANAGEMENT TESTS ==========
    
    @Test
    void createRoom_WithValidData_ShouldCreateAndReturnRoom() {
        // Given
        String number = "102";
        RoomType roomType = RoomType.SINGLE;
        BigDecimal price = BigDecimal.valueOf(100.00);
        String currency = "USD";
        Integer capacity = 1;
        String description = "Single room";
        
        when(roomRepository.existsByPropertyIdAndNumber(1L, number)).thenReturn(false);
        when(roomRepository.save(any(Room.class))).thenReturn(testRoom);
        
        // When
        Room result = roomService.createRoom(number, roomType, price, currency, capacity, description);
        
        // Then
        assertThat(result).isNotNull();
        assertThat(result.getNumber()).isEqualTo("101");
        assertThat(result.getStatus()).isEqualTo(RoomStatus.AVAILABLE);
        
        verify(roomRepository).existsByPropertyIdAndNumber(1L, number);
        verify(roomRepository).save(any(Room.class));
    }
    
    @Test
    void createRoom_WithExistingNumber_ShouldThrowConflictException() {
        // Given
        String number = "101";
        when(roomRepository.existsByPropertyIdAndNumber(1L, number)).thenReturn(true);
        
        // When & Then
        assertThatThrownBy(() -> roomService.createRoom(number, RoomType.SINGLE, 
            BigDecimal.valueOf(100.00), "USD", 1, "Description"))
            .isInstanceOf(ConflictException.class)
            .isInstanceOf(BusinessRuleException.class)
            .hasMessage("Room number already exists: " + number);
        
        verify(roomRepository).existsByPropertyIdAndNumber(1L, number);
        verify(roomRepository, never()).save(any(Room.class));
    }

    @Test
    void createRoom_WithSameNumberInDifferentPropertyAndHierarchy_ShouldSucceed() {
        when(roomRepository.existsByPropertyIdAndNumber(2L, "101")).thenReturn(false);
        when(roomRepository.save(any(Room.class))).thenAnswer(inv -> inv.getArgument(0));

        Room result = roomService.createRoom(
            2L, "101", RoomType.DELUXE, BigDecimal.valueOf(280.00), "EUR", 2,
            "Annex suite", "Alpine Annex", "North Wing", 1,
            new BigDecimal("48.50"), "1 King Bed"
        );

        assertThat(result.getPropertyId()).isEqualTo(2L);
        assertThat(result.getNumber()).isEqualTo("101");
        assertThat(result.getBuilding()).isEqualTo("Alpine Annex");
        assertThat(result.getWing()).isEqualTo("North Wing");
        assertThat(result.getFloor()).isEqualTo(1);
        assertThat(result.getAreaSqm()).isEqualByComparingTo("48.50");
        assertThat(result.getBedConfiguration()).isEqualTo("1 King Bed");
        verify(roomRepository).existsByPropertyIdAndNumber(2L, "101");
    }

    @Test
    void createRoom_ShouldTrimNumberAndUppercaseCurrency() {
        when(roomRepository.existsByPropertyIdAndNumber(1L, "105")).thenReturn(false);
        when(roomRepository.save(any(Room.class))).thenAnswer(inv -> inv.getArgument(0));

        Room result = roomService.createRoom(
            1L, " 105 ", RoomType.DOUBLE, BigDecimal.valueOf(190.00), "eur", 2,
            "Trimmed suite", "Main Lodge", "East", 1, new BigDecimal("35.00"), "1 Queen"
        );

        assertThat(result.getNumber()).isEqualTo("105");
        assertThat(result.getCurrency()).isEqualTo("EUR");
        verify(roomRepository).existsByPropertyIdAndNumber(1L, "105");
    }

    @Test
    void createRoom_WithInvalidHierarchyFields_ShouldThrowBusinessRuleExceptionNotConflict() {
        assertThatThrownBy(() -> roomService.createRoom(
            1L, "106", RoomType.SINGLE, BigDecimal.valueOf(120.00), "EUR", 1,
            "Bad area", "Main Lodge", null, 1, BigDecimal.ZERO, null
        ))
            .isInstanceOf(BusinessRuleException.class)
            .isNotInstanceOf(ConflictException.class)
            .hasMessageContaining("Room area must be between 0.01 and 9999.99");

        assertThatThrownBy(() -> roomService.createRoom(
            1L, "106", RoomType.SINGLE, BigDecimal.valueOf(120.00), "EUR", 1,
            "Overflow area", "Main Lodge", null, 1, new BigDecimal("10000.00"), null
        ))
            .isInstanceOf(BusinessRuleException.class)
            .isNotInstanceOf(ConflictException.class)
            .hasMessageContaining("Room area must be between 0.01 and 9999.99");

        assertThatThrownBy(() -> roomService.createRoom(
            1L, "106", RoomType.SINGLE, BigDecimal.valueOf(120.00), "EUR", 1,
            "Excess precision area", "Main Lodge", null, 1, new BigDecimal("42.555"), null
        ))
            .isInstanceOf(BusinessRuleException.class)
            .isNotInstanceOf(ConflictException.class)
            .hasMessageContaining("Room area must be between 0.01 and 9999.99");

        assertThatThrownBy(() -> roomService.createRoom(
            1L, "106", RoomType.SINGLE, BigDecimal.valueOf(120.00), "EUR", 1,
            "Bad floor", "Main Lodge", null, 250, new BigDecimal("20.00"), null
        ))
            .isInstanceOf(BusinessRuleException.class)
            .isNotInstanceOf(ConflictException.class)
            .hasMessageContaining("Floor must be between -5 and 200");
    }

    @Test
    void createRoom_WithNonUniqueDataIntegrityError_ShouldRethrowOriginalException() {
        when(roomRepository.existsByPropertyIdAndNumber(1L, "107")).thenReturn(false);
        org.springframework.dao.DataIntegrityViolationException checkErr =
            new org.springframework.dao.DataIntegrityViolationException("violates check constraint chk_room_area_sqm_positive");
        when(roomRepository.save(any(Room.class))).thenThrow(checkErr);

        assertThatThrownBy(() -> roomService.createRoom(
            1L, "107", RoomType.SINGLE, BigDecimal.valueOf(120.00), "EUR", 1,
            "DB check fail", "Main Lodge", null, 1, new BigDecimal("20.00"), null
        ))
            .isSameAs(checkErr)
            .isNotInstanceOf(ConflictException.class);
    }
    
    @Test
    void getRoomById_WithValidId_ShouldReturnRoom() {
        // Given
        Long roomId = 1L;
        when(roomRepository.findById(roomId)).thenReturn(Optional.of(testRoom));
        
        // When
        Room result = roomService.getRoomById(roomId);
        
        // Then
        assertThat(result).isEqualTo(testRoom);
        verify(roomRepository).findById(roomId);
    }
    
    @Test
    void getRoomById_WithInvalidId_ShouldThrowNotFoundException() {
        // Given
        Long roomId = 999L;
        when(roomRepository.findById(roomId)).thenReturn(Optional.empty());
        
        // When & Then
        assertThatThrownBy(() -> roomService.getRoomById(roomId))
            .isInstanceOf(NotFoundException.class)
            .hasMessage("Room not found with ID: " + roomId);
    }
    
    @Test
    void updateRoom_WithValidData_ShouldUpdateAndReturnRoom() {
        // Given
        Long roomId = 1L;
        String newNumber = "102";
        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(testRoom));
        when(roomRepository.existsByPropertyIdAndNumber(1L, newNumber)).thenReturn(false);
        when(roomRepository.save(any(Room.class))).thenReturn(testRoom);
        
        // When
        Room result = roomService.updateRoom(roomId, newNumber, RoomType.SINGLE, 
            BigDecimal.valueOf(120.00), "USD", 1, "Updated description", RoomStatus.AVAILABLE);
        
        // Then
        assertThat(result).isNotNull();
        verify(roomRepository).findByIdForUpdate(roomId);
        verify(roomRepository).existsByPropertyIdAndNumber(1L, newNumber);
        verify(roomRepository).save(testRoom);
    }
    
    @Test
    void deleteRoom_ShouldSetStatusToOutOfService() {
        // Given
        Long roomId = 1L;
        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(testRoom));
        when(reservationLookupPort.hasActiveConfirmedReservation(
                eq(roomId), any(LocalDate.class))).thenReturn(false);
        when(roomRepository.save(any(Room.class))).thenReturn(testRoom);
        
        // When
        roomService.deleteRoom(roomId);
        
        // Then
        verify(roomRepository).findByIdForUpdate(roomId);
        verify(roomRepository).save(testRoom);
    }

    @Test
    void deleteRoom_WithActiveConfirmedReservations_ShouldThrowBusinessRuleException() {
        Long roomId = 1L;
        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(testRoom));
        when(reservationLookupPort.hasActiveConfirmedReservation(
                eq(roomId), any(LocalDate.class))).thenReturn(true);

        assertThatThrownBy(() -> roomService.deleteRoom(roomId))
            .isInstanceOf(BusinessRuleException.class)
            .hasMessageContaining("active or upcoming confirmed reservations");

        verify(roomRepository, never()).save(any());
    }

    // ========== ROOM AVAILABILITY TESTS ==========
    
    @Test
    void isRoomAvailable_WithAvailableRoom_ShouldReturnTrue() {
        // Given
        Long roomId = 1L;
        LocalDate checkIn = LocalDate.now().plusDays(1);
        LocalDate checkOut = LocalDate.now().plusDays(3);
        
        when(roomRepository.findById(roomId)).thenReturn(Optional.of(testRoom));
        when(reservationLookupPort.hasConflictingReservations(roomId, checkIn, checkOut))
            .thenReturn(false);
        
        // When
        boolean result = roomService.isRoomAvailable(roomId, checkIn, checkOut);
        
        // Then
        assertThat(result).isTrue();
        verify(roomRepository).findById(roomId);
        verify(reservationLookupPort).hasConflictingReservations(roomId, checkIn, checkOut);
    }
    
    @Test
    void isRoomAvailable_WithOutOfServiceRoom_ShouldReturnFalse() {
        // Given
        Long roomId = 1L;
        testRoom.setStatus(RoomStatus.OUT_OF_SERVICE);
        LocalDate checkIn = LocalDate.now().plusDays(1);
        LocalDate checkOut = LocalDate.now().plusDays(3);
        
        when(roomRepository.findById(roomId)).thenReturn(Optional.of(testRoom));
        
        // When
        boolean result = roomService.isRoomAvailable(roomId, checkIn, checkOut);
        
        // Then
        assertThat(result).isFalse();
        verify(roomRepository).findById(roomId);
        verify(reservationLookupPort, never()).hasConflictingReservations(anyLong(), any(), any());
    }

    @Test
    void isRoomAvailable_WithOccupiedRoom_ShouldReturnTrueWhenNoOverlappingReservations() {
        // Given - Room physically occupied today, but no overlapping reservation on requested future dates
        Long roomId = 1L;
        testRoom.setStatus(RoomStatus.OCCUPIED);
        LocalDate checkIn = LocalDate.now().plusDays(5);
        LocalDate checkOut = LocalDate.now().plusDays(10);
        
        when(roomRepository.findById(roomId)).thenReturn(Optional.of(testRoom));
        when(reservationLookupPort.hasConflictingReservations(roomId, checkIn, checkOut))
            .thenReturn(false);
        
        // When
        boolean result = roomService.isRoomAvailable(roomId, checkIn, checkOut);
        
        // Then - Decoupled dynamic availability allows booking
        assertThat(result).isTrue();
        verify(roomRepository).findById(roomId);
        verify(reservationLookupPort).hasConflictingReservations(roomId, checkIn, checkOut);
    }
    
    @Test
    void isRoomAvailable_WithOverlappingReservations_ShouldReturnFalse() {
        // Given
        Long roomId = 1L;
        LocalDate checkIn = LocalDate.now().plusDays(1);
        LocalDate checkOut = LocalDate.now().plusDays(3);
        
        when(roomRepository.findById(roomId)).thenReturn(Optional.of(testRoom));
        when(reservationLookupPort.hasConflictingReservations(roomId, checkIn, checkOut))
            .thenReturn(true);
        
        // When
        boolean result = roomService.isRoomAvailable(roomId, checkIn, checkOut);
        
        // Then
        assertThat(result).isFalse();
        verify(roomRepository).findById(roomId);
        verify(reservationLookupPort).hasConflictingReservations(roomId, checkIn, checkOut);
    }

    // ========== ROOM STATUS MANAGEMENT TESTS ==========
    
    @Test
    void updateRoomStatus_WithValidStatus_ShouldUpdateRoomAndLogChange() {
        // Given
        Long roomId = 1L;
        RoomStatus newStatus = RoomStatus.OCCUPIED;
        
        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(testRoom));
        when(roomRepository.save(any(Room.class))).thenReturn(testRoom);
        when(roomStatusUpdateRepository.save(any(RoomStatusUpdate.class))).thenReturn(new RoomStatusUpdate());
        
        // When
        Room result = roomService.updateRoomStatus(roomId, newStatus, testUser);
        
        // Then
        assertThat(result).isNotNull();
        verify(roomRepository).findByIdForUpdate(roomId);
        verify(roomRepository).save(testRoom);
        verify(roomStatusUpdateRepository).save(any(RoomStatusUpdate.class));
    }
    
    @Test
    void markRoomAsAvailable_ShouldSetStatusToAvailable() {
        // Given
        Long roomId = 1L;
        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(testRoom));
        when(roomRepository.save(any(Room.class))).thenReturn(testRoom);
        when(roomStatusUpdateRepository.save(any(RoomStatusUpdate.class))).thenReturn(new RoomStatusUpdate());
        
        // When
        Room result = roomService.markRoomAsAvailable(roomId, testUser);
        
        // Then
        assertThat(result).isNotNull();
        verify(roomRepository).findByIdForUpdate(roomId);
        verify(roomRepository).save(testRoom);
        verify(roomStatusUpdateRepository).save(any(RoomStatusUpdate.class));
    }
    
    @Test
    void markRoomAsOutOfService_ShouldSetStatusToOutOfServiceAndLogReason() {
        // Given
        Long roomId = 1L;
        String reason = "Maintenance required";
        
        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(testRoom));
        when(roomRepository.save(any(Room.class))).thenReturn(testRoom);
        when(roomStatusUpdateRepository.save(any(RoomStatusUpdate.class))).thenReturn(new RoomStatusUpdate());
        
        // When
        Room result = roomService.markRoomAsOutOfService(roomId, reason, testUser);
        
        // Then
        assertThat(result).isNotNull();
        verify(roomRepository).findByIdForUpdate(roomId);
        verify(roomRepository).save(testRoom);
        verify(roomStatusUpdateRepository).save(any(RoomStatusUpdate.class));
    }

    // ========== AUTOMATIC STATUS UPDATE TESTS ==========
    
    @Test
    void updateRoomStatusAutomatically_ShouldUpdateRoomAndLogAsAutomatic() {
        // Given
        Long roomId = 1L;
        RoomStatus newStatus = RoomStatus.OCCUPIED;
        String reason = "Guest checked in";
        
        User systemUser = new User();
        systemUser.setId(999L);
        systemUser.setEmail("system@hotel.com");
        systemUser.setRole(Role.ADMIN);
        
        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(testRoom));
        when(roomRepository.save(any(Room.class))).thenReturn(testRoom);
        when(userIdentityPort.findByEmail("system@hotel.com")).thenReturn(Optional.of(systemUser));
        when(roomStatusUpdateRepository.save(any(RoomStatusUpdate.class))).thenReturn(new RoomStatusUpdate());
        
        // When
        Room result = roomService.updateRoomStatusAutomatically(roomId, newStatus, reason);
        
        // Then
        assertThat(result).isNotNull();
        verify(roomRepository).findByIdForUpdate(roomId);
        verify(roomRepository).save(testRoom);
        verify(userIdentityPort).findByEmail("system@hotel.com");
        verify(roomStatusUpdateRepository).save(any(RoomStatusUpdate.class));
    }
    
    @Test
    void markRoomAsOccupiedAutomatically_ShouldUpdateRoomStatus() {
        // Given
        Long roomId = 1L;
        String reason = "Guest checked in - Reservation ID: 123";
        
        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(testRoom));
        when(roomRepository.save(any(Room.class))).thenReturn(testRoom);
        when(roomStatusUpdateRepository.save(any(RoomStatusUpdate.class))).thenReturn(new RoomStatusUpdate());
        
        // When
        Room result = roomService.markRoomAsOccupiedAutomatically(roomId, reason);
        
        // Then
        assertThat(result).isNotNull();
        verify(roomRepository).findByIdForUpdate(roomId);
        verify(roomRepository).save(testRoom);
        verify(roomStatusUpdateRepository).save(any(RoomStatusUpdate.class));
    }
    
    @Test
    void markRoomAsAvailableAutomatically_ShouldUpdateRoomStatus() {
        // Given
        Long roomId = 1L;
        String reason = "Guest checked out - Reservation ID: 123";
        
        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(testRoom));
        when(roomRepository.save(any(Room.class))).thenReturn(testRoom);
        when(roomStatusUpdateRepository.save(any(RoomStatusUpdate.class))).thenReturn(new RoomStatusUpdate());
        
        // When
        Room result = roomService.markRoomAsAvailableAutomatically(roomId, reason);
        
        // Then
        assertThat(result).isNotNull();
        verify(roomRepository).findByIdForUpdate(roomId);
        verify(roomRepository).save(testRoom);
        verify(roomStatusUpdateRepository).save(any(RoomStatusUpdate.class));
    }

    // ========== EQUIPMENT MANAGEMENT TESTS ==========
    
    @Test
    void addEquipmentToRoom_WithValidData_ShouldCreateEquipment() {
        // Given
        Long roomId = 1L;
        String name = "Mini Bar";
        EquipmentType type = EquipmentType.APPLIANCES;
        String description = "Stocked mini bar";
        Integer quantity = 1;
        
        when(roomRepository.findById(roomId)).thenReturn(Optional.of(testRoom));
        when(equipmentRepository.save(any(Equipment.class))).thenReturn(testEquipment);
        
        // When
        Equipment result = roomService.addEquipmentToRoom(roomId, name, type, description, quantity);
        
        // Then
        assertThat(result).isNotNull();
        verify(roomRepository).findById(roomId);
        verify(equipmentRepository).save(any(Equipment.class));
    }
    
    @Test
    void getRoomEquipment_WithValidRoom_ShouldReturnEquipmentList() {
        // Given
        Long roomId = 1L;
        List<Equipment> equipmentList = Arrays.asList(testEquipment);
        
        when(roomRepository.findById(roomId)).thenReturn(Optional.of(testRoom));
        when(equipmentRepository.findByIsActiveTrue()).thenReturn(equipmentList);
        
        // When
        List<Equipment> result = roomService.getRoomEquipment(roomId);
        
        // Then
        assertThat(result).hasSize(1);
        assertThat(result).contains(testEquipment);
        verify(roomRepository).findById(roomId);
        verify(equipmentRepository).findByIsActiveTrue();
    }

    // ========== PHOTO MANAGEMENT TESTS ==========
    
    @Test
    void addRoomPhoto_WithValidData_ShouldCreatePhoto() {
        // Given
        Long roomId = 1L;
        String imageUrl = "https://example.com/photo.jpg";
        String caption = "Room view";
        boolean isPrimary = true;
        
        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(testRoom));
        when(roomPhotoRepository.findByRoomAndIsPrimaryTrue(testRoom)).thenReturn(Optional.empty());
        when(roomPhotoRepository.save(any(RoomPhoto.class))).thenReturn(testPhoto);
        
        // When
        RoomPhoto result = roomService.addRoomPhoto(roomId, imageUrl, caption, isPrimary);
        
        // Then
        assertThat(result).isNotNull();
        verify(roomRepository).findByIdForUpdate(roomId);
        verify(roomPhotoRepository).save(any(RoomPhoto.class));
    }
    
    @Test
    void setPrimaryPhoto_ShouldUnsetOtherPrimaryPhotos() {
        // Given
        Long photoId = 1L;
        RoomPhoto existingPrimary = new RoomPhoto();
        existingPrimary.setIsPrimary(true);
        
        when(roomPhotoRepository.findById(photoId)).thenReturn(Optional.of(testPhoto));
        when(roomRepository.findByIdForUpdate(testRoom.getId())).thenReturn(Optional.of(testRoom));
        when(roomPhotoRepository.findByRoomAndIsPrimaryTrue(testRoom)).thenReturn(Optional.of(existingPrimary));
        when(roomPhotoRepository.save(any(RoomPhoto.class))).thenReturn(testPhoto);
        
        // When
        RoomPhoto result = roomService.setPrimaryPhoto(photoId);
        
        // Then
        assertThat(result).isNotNull();
        verify(roomPhotoRepository).findById(photoId);
        verify(roomPhotoRepository, times(2)).save(any(RoomPhoto.class)); // Unset old + set new
    }

    // ========== SEARCH AND FILTERING TESTS ==========
    
    @Test
    void getRoomsByType_ShouldReturnRoomsOfSpecifiedType() {
        // Given
        RoomType roomType = RoomType.DELUXE;
        List<Room> rooms = Arrays.asList(testRoom);
        
        when(roomRepository.findByRoomType(roomType)).thenReturn(rooms);
        
        // When
        List<Room> result = roomService.getRoomsByType(roomType);
        
        // Then
        assertThat(result).hasSize(1);
        assertThat(result).contains(testRoom);
        verify(roomRepository).findByRoomType(roomType);
    }
    
    @Test
    void getRoomsByStatus_ShouldReturnRoomsOfSpecifiedStatus() {
        // Given
        RoomStatus status = RoomStatus.AVAILABLE;
        List<Room> rooms = Arrays.asList(testRoom);
        
        when(roomRepository.findByStatus(status)).thenReturn(rooms);
        
        // When
        List<Room> result = roomService.getRoomsByStatus(status);
        
        // Then
        assertThat(result).hasSize(1);
        assertThat(result).contains(testRoom);
        verify(roomRepository).findByStatus(status);
    }

    // ========== STATISTICS TESTS ==========
    
    @Test
    void getRoomStatistics_ShouldReturnCorrectStatistics() {
        // Given
        when(roomRepository.count()).thenReturn(10L);
        when(roomRepository.countByStatus(RoomStatus.AVAILABLE)).thenReturn(5L);
        when(roomRepository.countByStatus(RoomStatus.OCCUPIED)).thenReturn(3L);
        when(roomRepository.countByStatus(RoomStatus.OUT_OF_SERVICE)).thenReturn(2L);
        
        // When
        RoomService.RoomStatistics result = roomService.getRoomStatistics();
        
        // Then
        assertThat(result.getTotalRooms()).isEqualTo(10L);
        assertThat(result.getAvailableRooms()).isEqualTo(5L);
        assertThat(result.getOccupiedRooms()).isEqualTo(3L);
        assertThat(result.getOutOfServiceRooms()).isEqualTo(2L);
        
        verify(roomRepository).count();
        verify(roomRepository).countByStatus(RoomStatus.AVAILABLE);
        verify(roomRepository).countByStatus(RoomStatus.OCCUPIED);
        verify(roomRepository).countByStatus(RoomStatus.OUT_OF_SERVICE);
    }

    @Test
    void updateRoom_ToOutOfServiceWithActiveReservations_ShouldThrowBusinessRuleException() {
        when(roomRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(testRoom));
        when(reservationLookupPort.hasActiveConfirmedReservation(
                eq(1L), any(LocalDate.class))).thenReturn(true);

        assertThatThrownBy(() -> roomService.updateRoom(
                1L, "101", RoomType.SINGLE, new BigDecimal("100.00"), "USD", 2, "Desc", RoomStatus.OUT_OF_SERVICE))
            .isInstanceOf(BusinessRuleException.class)
            .hasMessageContaining("active or future confirmed reservations");

        verify(roomRepository, never()).save(any());
    }

    @Test
    void updateRoomStatus_ToOutOfServiceWithActiveReservations_ShouldThrowBusinessRuleException() {
        when(roomRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(testRoom));
        when(reservationLookupPort.hasActiveConfirmedReservation(
                eq(1L), any(LocalDate.class))).thenReturn(true);

        assertThatThrownBy(() -> roomService.updateRoomStatus(1L, RoomStatus.OUT_OF_SERVICE, testUser))
            .isInstanceOf(BusinessRuleException.class)
            .hasMessageContaining("active or future confirmed reservations");

        verify(roomRepository, never()).save(any());
    }
}