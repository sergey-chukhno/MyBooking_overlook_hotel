package com.MyBooking.room.service;

import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.common.exception.ConflictException;
import com.MyBooking.common.port.ReservationLookupPort;
import com.MyBooking.room.domain.*;
import com.MyBooking.room.repository.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RoomMerchandisingServiceTest {

    @Mock private RoomAttributeRepository attributeRepository;
    @Mock private RoomAttributeAssignmentRepository assignmentRepository;
    @Mock private RoomConnectionRepository connectionRepository;
    @Mock private VirtualSuiteRepository virtualSuiteRepository;
    @Mock private VirtualSuiteComponentRepository virtualSuiteComponentRepository;
    @Mock private RoomRepository roomRepository;
    @Mock private PropertyRepository propertyRepository;
    @Mock private ReservationLookupPort reservationLookupPort;

    @InjectMocks private RoomMerchandisingService service;

    @Test
    void isConnectedGraph_HandlesChainCycleAndDisconnectedComponents() {
        RoomConnection ab = new RoomConnection(1L, 1L, 2L, RoomConnectionType.INTERIOR_DOOR);
        RoomConnection bc = new RoomConnection(1L, 2L, 3L, RoomConnectionType.SHARED_FOYER);
        RoomConnection ca = new RoomConnection(1L, 3L, 1L, RoomConnectionType.ADJACENT_BALCONY);

        assertThat(RoomMerchandisingService.isConnectedGraph(Set.of(1L, 2L, 3L), List.of(ab, bc))).isTrue();
        assertThat(RoomMerchandisingService.isConnectedGraph(Set.of(1L, 2L, 3L), List.of(ab, bc, ca))).isTrue();
        assertThat(RoomMerchandisingService.isConnectedGraph(Set.of(1L, 2L, 3L), List.of(ab))).isFalse();
        assertThat(RoomMerchandisingService.isConnectedGraph(Set.of(1L, 2L), List.of())).isFalse();
    }

    @Test
    void normalizeFilterCodes_SplitsTrimsUppercasesAndDeduplicates() {
        List<String> normalized = RoomMerchandisingService.normalizeFilterCodes(
                List.of(" alpine_view, balcony ", "BALCONY", "", "fireplace")
        );
        assertThat(normalized).containsExactly("ALPINE_VIEW", "BALCONY", "FIREPLACE");
    }

    @Test
    void createConnection_RejectsSelfAndCrossProperty() {
        Room r1 = room(10L, 1L, "101");
        Room r2 = room(20L, 2L, "101");

        assertThatThrownBy(() -> service.createConnection(r1, r1, RoomConnectionType.INTERIOR_DOOR))
                .isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> service.createConnection(r1, r2, RoomConnectionType.INTERIOR_DOOR))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void createConnection_EnforcesCanonicalOrderingAndRejectsDuplicates() {
        Room r1 = room(25L, 1L, "202");
        Room r2 = room(12L, 1L, "201");
        when(roomRepository.findAllByIdsForUpdateOrdered(List.of(12L, 25L))).thenReturn(List.of(r2, r1));
        when(connectionRepository.existsByRoomAIdAndRoomBId(12L, 25L)).thenReturn(true);

        assertThatThrownBy(() -> service.createConnection(r1, r2, RoomConnectionType.INTERIOR_DOOR))
                .isInstanceOf(ConflictException.class);
        verify(roomRepository).findAllByIdsForUpdateOrdered(List.of(12L, 25L));
    }

    @Test
    void deleteConnection_RejectsWhenActiveVirtualSuiteWouldDisconnect() {
        Room r1 = room(10L, 1L, "101");
        Room r2 = room(20L, 1L, "102");

        RoomConnection edge = new RoomConnection(1L, 10L, 20L, RoomConnectionType.INTERIOR_DOOR);
        edge.setId(99L);

        VirtualSuite suite = new VirtualSuite();
        suite.setId(7L);
        suite.setPropertyId(1L);
        suite.setCode("PRES_SUITE");
        suite.setActive(true);

        when(roomRepository.findAllByIdsForUpdateOrdered(List.of(10L, 20L))).thenReturn(List.of(r1, r2));
        when(connectionRepository.findByRoomAIdAndRoomBId(10L, 20L)).thenReturn(Optional.of(edge));
        when(virtualSuiteRepository.findByPropertyIdAndActiveTrueOrderByCodeAsc(1L)).thenReturn(List.of(suite));
        when(connectionRepository.findByPropertyId(1L)).thenReturn(List.of(edge));
        when(virtualSuiteComponentRepository.findByIdVirtualSuiteIdIn(List.of(7L)))
                .thenReturn(List.of(new VirtualSuiteComponent(7L, 10L), new VirtualSuiteComponent(7L, 20L)));

        assertThatThrownBy(() -> service.deleteConnection(r1, r2))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("PRES_SUITE");
        verify(roomRepository).findAllByIdsForUpdateOrdered(List.of(10L, 20L));
    }

    @Test
    void resolveRoomIdsMatchingAllAttributeCodes_RejectsMoreThan20Codes() {
        List<String> tooMany = java.util.stream.IntStream.rangeClosed(1, 21)
                .mapToObj(i -> "ATTR_" + i)
                .toList();
        assertThatThrownBy(() -> service.resolveRoomIdsMatchingAllAttributeCodes(tooMany))
                .isInstanceOf(BusinessRuleException.class);
    }

    private Room room(Long id, Long propertyId, String number) {
        Room r = new Room();
        r.setId(id);
        r.setPropertyId(propertyId);
        r.setNumber(number);
        r.setRoomType(RoomType.DELUXE);
        r.setCapacity(2);
        r.setPrice(java.math.BigDecimal.valueOf(250));
        r.setCurrency("EUR");
        r.setStatus(RoomStatus.AVAILABLE);
        return r;
    }
}
