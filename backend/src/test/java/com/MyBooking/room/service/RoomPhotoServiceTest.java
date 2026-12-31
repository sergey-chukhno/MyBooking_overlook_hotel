package com.MyBooking.room.service;

import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.NotFoundException;
import com.MyBooking.room.domain.Room;
import com.MyBooking.room.domain.RoomPhoto;
import com.MyBooking.room.dto.RoomPhotoCreateRequestDto;
import com.MyBooking.room.dto.RoomPhotoDto;
import com.MyBooking.room.dto.RoomPhotoUpdateRequestDto;
import com.MyBooking.room.repository.RoomPhotoRepository;
import com.MyBooking.room.repository.RoomRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RoomPhotoServiceTest {

    @Mock private RoomRepository roomRepository;
    @Mock private RoomPhotoRepository roomPhotoRepository;

    private RoomPhotoService service;
    private Room room;

    @BeforeEach
    void setUp() {
        service = new RoomPhotoService(roomRepository, roomPhotoRepository, new MediaUrlValidator(Set.of()));
        room = new Room();
        room.setId(10L);
        room.setPublicId(UUID.randomUUID());
        lenient().when(roomRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(room));
    }

    @Test
    @DisplayName("Auto-promotes the first active photo to primary when room has no active primary")
    void addFirstPhotoAutoPromotesPrimary() {
        when(roomPhotoRepository.countByRoomId(10L)).thenReturn(0L);
        when(roomPhotoRepository.findByRoomAndIsPrimaryTrueAndIsActiveTrue(room)).thenReturn(Optional.empty());
        when(roomPhotoRepository.findAllByRoomIdAndIsPrimaryTrue(10L)).thenReturn(List.of());
        when(roomPhotoRepository.findNextDisplayOrderForRoom(room)).thenReturn(1);
        when(roomPhotoRepository.saveAndFlush(any(RoomPhoto.class))).thenAnswer(inv -> {
            RoomPhoto p = inv.getArgument(0);
            p.setId(1L);
            p.setPublicId(UUID.randomUUID());
            return p;
        });

        RoomPhotoCreateRequestDto req = new RoomPhotoCreateRequestDto();
        req.setPhotoUrl("/images/hotel/suite-deluxe.jpg");
        req.setCaption("Hero shot");
        req.setIsPrimary(false);

        RoomPhotoDto result = service.addPhoto(room, req);
        assertThat(result.getIsPrimary()).isTrue();
        assertThat(result.getIsActive()).isTrue();
        assertThat(result.getDisplayOrder()).isEqualTo(1);
        assertThat(result.getPhotoType()).isEqualTo("STANDARD");
    }

    @Test
    @DisplayName("Deleting primary photo promotes the next active photo and compacts display order")
    void deletePrimaryPromotesNextActivePhoto() {
        RoomPhoto p1 = photo(1L, 1, true, true);
        RoomPhoto p2 = photo(2L, 2, false, false); // inactive — must NOT be promoted
        RoomPhoto p3 = photo(3L, 3, false, true);

        when(roomPhotoRepository.findByPublicIdAndRoomId(p1.getPublicId(), 10L)).thenReturn(Optional.of(p1));
        when(roomPhotoRepository.findByRoomIdOrderByDisplayOrderAscIdAsc(10L)).thenReturn(new ArrayList<>(List.of(p2, p3)));

        service.deletePhoto(room, p1.getPublicId());

        verify(roomPhotoRepository).delete(p1);
        assertThat(p2.getDisplayOrder()).isEqualTo(1);
        assertThat(p2.getIsPrimary()).isFalse();
        assertThat(p3.getDisplayOrder()).isEqualTo(2);
        assertThat(p3.getIsPrimary()).isTrue();
        verify(roomPhotoRepository).saveAllAndFlush(anyList());
    }

    @Test
    @DisplayName("Deactivating primary photo clears primary and promotes next active photo")
    void deactivatePrimaryPromotesNextActive() {
        RoomPhoto p1 = photo(1L, 1, true, true);
        RoomPhoto p2 = photo(2L, 2, false, true);

        when(roomPhotoRepository.findByPublicIdAndRoomId(p1.getPublicId(), 10L)).thenReturn(Optional.of(p1));
        when(roomPhotoRepository.saveAndFlush(any(RoomPhoto.class))).thenAnswer(inv -> inv.getArgument(0));
        when(roomPhotoRepository.findByRoomIdAndIsActiveTrueOrderByDisplayOrderAscIdAsc(10L)).thenReturn(List.of(p2));

        RoomPhotoUpdateRequestDto req = new RoomPhotoUpdateRequestDto();
        req.setIsActive(false);

        RoomPhotoDto updated = service.updatePhoto(room, p1.getPublicId(), req);
        assertThat(updated.getIsActive()).isFalse();
        assertThat(updated.getIsPrimary()).isFalse();
        assertThat(p2.getIsPrimary()).isTrue();
    }

    @Test
    @DisplayName("Reorder rejects duplicates, incomplete lists, and foreign UUIDs without mutating")
    void reorderValidationIsAtomic() {
        RoomPhoto p1 = photo(1L, 1, true, true);
        RoomPhoto p2 = photo(2L, 2, false, true);
        when(roomPhotoRepository.findByRoomIdOrderByDisplayOrderAscIdAsc(10L)).thenReturn(List.of(p1, p2));

        // Duplicate
        assertThatThrownBy(() -> service.reorderPhotos(room, List.of(p1.getPublicId(), p1.getPublicId())))
                .isInstanceOf(BusinessRuleException.class);
        // Incomplete
        assertThatThrownBy(() -> service.reorderPhotos(room, List.of(p1.getPublicId())))
                .isInstanceOf(BusinessRuleException.class);
        // Foreign UUID
        assertThatThrownBy(() -> service.reorderPhotos(room, List.of(p1.getPublicId(), UUID.randomUUID())))
                .isInstanceOf(NotFoundException.class);

        verify(roomPhotoRepository, never()).saveAllAndFlush(anyList());
    }

    @Test
    @DisplayName("Rejects relabeling a MODEL_3D_GLB .glb asset to STANDARD")
    void rejectsRelabelingGlbToStandard() {
        RoomPhoto p = photo(1L, 1, true, true);
        p.setPhotoUrl("/images/hotel/models/suite-101.glb");
        p.setPhotoType("MODEL_3D_GLB");
        when(roomPhotoRepository.findByPublicIdAndRoomId(p.getPublicId(), 10L)).thenReturn(Optional.of(p));

        RoomPhotoUpdateRequestDto req = new RoomPhotoUpdateRequestDto();
        req.setPhotoType("STANDARD");

        assertThatThrownBy(() -> service.updatePhoto(room, p.getPublicId(), req))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    @DisplayName("Demoting primary photo #1 promotes active photo #2 instead of re-promoting itself")
    void demoteFirstPrimaryPromotesSecondActivePhoto() {
        RoomPhoto p1 = photo(1L, 1, true, true);
        RoomPhoto p2 = photo(2L, 2, false, true);

        when(roomPhotoRepository.findByPublicIdAndRoomId(p1.getPublicId(), 10L)).thenReturn(Optional.of(p1));
        when(roomPhotoRepository.saveAndFlush(any(RoomPhoto.class))).thenAnswer(inv -> inv.getArgument(0));
        when(roomPhotoRepository.findByRoomIdAndIsActiveTrueOrderByDisplayOrderAscIdAsc(10L)).thenReturn(List.of(p1, p2));

        RoomPhotoUpdateRequestDto req = new RoomPhotoUpdateRequestDto();
        req.setIsPrimary(false);

        RoomPhotoDto updated = service.updatePhoto(room, p1.getPublicId(), req);
        assertThat(updated.getIsPrimary()).isFalse();
        assertThat(p1.getIsPrimary()).isFalse();
        assertThat(p2.getIsPrimary()).isTrue();
    }

    @Test
    @DisplayName("Demoting the sole active primary photo keeps it primary and reflects true in returned DTO")
    void demoteSoleActivePrimaryKeepsSelfPrimary() {
        RoomPhoto p1 = photo(1L, 1, true, true);

        when(roomPhotoRepository.findByPublicIdAndRoomId(p1.getPublicId(), 10L)).thenReturn(Optional.of(p1));
        when(roomPhotoRepository.saveAndFlush(any(RoomPhoto.class))).thenAnswer(inv -> inv.getArgument(0));
        when(roomPhotoRepository.findByRoomIdAndIsActiveTrueOrderByDisplayOrderAscIdAsc(10L)).thenReturn(List.of(p1));

        RoomPhotoUpdateRequestDto req = new RoomPhotoUpdateRequestDto();
        req.setIsPrimary(false);

        RoomPhotoDto updated = service.updatePhoto(room, p1.getPublicId(), req);
        assertThat(updated.getIsPrimary()).isTrue();
        assertThat(p1.getIsPrimary()).isTrue();
    }

    @Test
    @DisplayName("Reactivating an inactive photo when room has no active primary auto-promotes it")
    void reactivateInactivePhotoWhenNoActivePrimaryAutoPromotes() {
        RoomPhoto p1 = photo(1L, 1, false, false);

        when(roomPhotoRepository.findByPublicIdAndRoomId(p1.getPublicId(), 10L)).thenReturn(Optional.of(p1));
        when(roomPhotoRepository.saveAndFlush(any(RoomPhoto.class))).thenAnswer(inv -> inv.getArgument(0));
        when(roomPhotoRepository.findByRoomIdAndIsActiveTrueOrderByDisplayOrderAscIdAsc(10L)).thenReturn(List.of(p1));

        RoomPhotoUpdateRequestDto req = new RoomPhotoUpdateRequestDto();
        req.setIsActive(true);

        RoomPhotoDto updated = service.updatePhoto(room, p1.getPublicId(), req);
        assertThat(updated.getIsActive()).isTrue();
        assertThat(updated.getIsPrimary()).isTrue();
        assertThat(p1.getIsPrimary()).isTrue();
    }

    @Test
    @DisplayName("Rejects captions containing null bytes or CRLF control characters")
    void rejectsCaptionWithNullByteOrControlChars() {
        when(roomPhotoRepository.countByRoomId(10L)).thenReturn(0L);

        RoomPhotoCreateRequestDto nullByteReq = new RoomPhotoCreateRequestDto();
        nullByteReq.setPhotoUrl("/images/hotel/suite-deluxe.jpg");
        nullByteReq.setCaption("Suite\u0000101");

        assertThatThrownBy(() -> service.addPhoto(room, nullByteReq))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("control characters");

        RoomPhotoCreateRequestDto crlfReq = new RoomPhotoCreateRequestDto();
        crlfReq.setPhotoUrl("/images/hotel/suite-deluxe.jpg");
        crlfReq.setCaption("Line1\r\nLine2");

        assertThatThrownBy(() -> service.addPhoto(room, crlfReq))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("control characters");
    }

    @Test
    @DisplayName("Adding an explicit primary photo skips the redundant active-primary lookup")
    void addExplicitPrimarySkipsActivePrimaryLookup() {
        when(roomPhotoRepository.countByRoomId(10L)).thenReturn(1L);
        when(roomPhotoRepository.findAllByRoomIdAndIsPrimaryTrue(10L)).thenReturn(List.of());
        when(roomPhotoRepository.findNextDisplayOrderForRoom(room)).thenReturn(2);
        when(roomPhotoRepository.saveAndFlush(any(RoomPhoto.class))).thenAnswer(inv -> {
            RoomPhoto p = inv.getArgument(0);
            p.setId(2L);
            p.setPublicId(UUID.randomUUID());
            return p;
        });

        RoomPhotoCreateRequestDto req = new RoomPhotoCreateRequestDto();
        req.setPhotoUrl("/images/hotel/hero-overlook.jpg");
        req.setIsPrimary(true);
        req.setIsActive(true);

        RoomPhotoDto dto = service.addPhoto(room, req);
        assertThat(dto.getIsPrimary()).isTrue();
        assertThat(dto.getRoomPublicId()).isEqualTo(room.getPublicId());
        verify(roomPhotoRepository, never()).findByRoomAndIsPrimaryTrueAndIsActiveTrue(any());
    }

    @Test
    @DisplayName("Updating only caption on an already-active non-primary photo skips full active-gallery SELECT")
    void updateNonPrimaryCaptionDoesNotQueryActiveGallery() {
        RoomPhoto p2 = photo(2L, 2, false, true);
        when(roomPhotoRepository.findByPublicIdAndRoomId(p2.getPublicId(), 10L)).thenReturn(Optional.of(p2));
        when(roomPhotoRepository.saveAndFlush(any(RoomPhoto.class))).thenAnswer(inv -> inv.getArgument(0));

        RoomPhotoUpdateRequestDto req = new RoomPhotoUpdateRequestDto();
        req.setCaption("Updated view caption");

        RoomPhotoDto dto = service.updatePhoto(room, p2.getPublicId(), req);
        assertThat(dto.getCaption()).isEqualTo("Updated view caption");
        assertThat(dto.getRoomPublicId()).isEqualTo(room.getPublicId());
        verify(roomPhotoRepository, never()).findByRoomIdAndIsActiveTrueOrderByDisplayOrderAscIdAsc(any());
    }

    @Test
    @DisplayName("Deleting the trailing non-primary photo skips saveAllAndFlush on remaining rows")
    void deleteLastNonPrimaryPhotoSkipsSaveAllAndFlush() {
        RoomPhoto p1 = photo(1L, 1, true, true);
        RoomPhoto p2 = photo(2L, 2, false, true);
        when(roomPhotoRepository.findByPublicIdAndRoomId(p2.getPublicId(), 10L)).thenReturn(Optional.of(p2));
        when(roomPhotoRepository.findByRoomIdOrderByDisplayOrderAscIdAsc(10L)).thenReturn(List.of(p1));

        service.deletePhoto(room, p2.getPublicId());

        verify(roomPhotoRepository).delete(p2);
        verify(roomPhotoRepository, never()).saveAllAndFlush(anyList());
    }

    @Test
    @DisplayName("Batched active gallery hydration uses caller-provided roomPublicId without touching lazy Room")
    void getActivePhotosByRoomIdsUsesProvidedRoomPublicIdWithoutTouchingLazyRoom() {
        RoomPhoto detached = new RoomPhoto("/images/hotel/suite-deluxe.jpg", null, 1, "Detached");
        detached.setId(5L);
        detached.setPublicId(UUID.randomUUID());
        detached.setIsPrimary(true);
        detached.setIsActive(true);
        detached.setPhotoType("STANDARD");

        when(roomPhotoRepository.findActivePhotosWithRoomIdInOrdered(Set.of(10L)))
                .thenReturn(Collections.singletonList(new Object[]{detached, 10L}));

        Map<Long, List<RoomPhotoDto>> grouped = service.getActivePhotosByRoomIds(Map.of(10L, room.getPublicId()));
        assertThat(grouped).containsKey(10L);
        assertThat(grouped.get(10L)).hasSize(1);
        assertThat(grouped.get(10L).get(0).getRoomPublicId()).isEqualTo(room.getPublicId());
    }

    private RoomPhoto photo(Long id, int order, boolean primary, boolean active) {
        RoomPhoto p = new RoomPhoto("/images/hotel/suite-deluxe.jpg", room, order, "Photo " + id);
        p.setId(id);
        p.setPublicId(UUID.randomUUID());
        p.setIsPrimary(primary);
        p.setIsActive(active);
        p.setPhotoType("STANDARD");
        return p;
    }
}
