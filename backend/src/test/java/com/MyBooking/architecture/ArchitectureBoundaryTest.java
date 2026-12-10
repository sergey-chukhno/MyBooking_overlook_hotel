package com.MyBooking.architecture;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

/**
 * P4-W1-T04: Automated Modular Monolith Fitness Gate (ArchUnit on Java 25 bytecode).
 *
 * <p>Enforces the 7-bounded-context Modular Monolith boundaries established across
 * Wave 1 (P4-W1-T01..T03) so future feature waves cannot re-introduce cross-module
 * repository coupling, unschematized JPA entities, controller-to-repository bypasses,
 * or cyclic service dependencies.
 */
class ArchitectureBoundaryTest {

    private static final List<String> BUSINESS_MODULES = List.of(
            "auth",
            "employee",
            "announcement",
            "room",
            "installation",
            "reservation",
            "event",
            "loyalty",
            "feedback",
            "analytics"
    );

    private static final Set<String> VALID_DOMAIN_SCHEMAS = Set.of(
            "auth",
            "work",
            "room",
            "booking",
            "event",
            "loyalty",
            "feedback"
    );

    private static JavaClasses productionClasses;

    @BeforeAll
    static void importProductionClasses() {
        productionClasses = new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages("com.MyBooking");
    }

    @Test
    @DisplayName("Rule 1: Strict Repository Isolation — no module may access another module's repository package")
    void modulesMustNotAccessForeignRepositories() {
        for (String sourceModule : BUSINESS_MODULES) {
            String[] foreignRepoPackages = BUSINESS_MODULES.stream()
                    .filter(target -> !target.equals(sourceModule))
                    .map(target -> "com.MyBooking." + target + ".repository..")
                    .toArray(String[]::new);

            noClasses()
                    .that().resideInAPackage("com.MyBooking." + sourceModule + "..")
                    .should().dependOnClassesThat().resideInAnyPackage(foreignRepoPackages)
                    .because("Module '" + sourceModule + "' must communicate with other modules via com.MyBooking.common.port.* instead of foreign repositories (P4-W1-T03)")
                    .check(productionClasses);
        }
    }

    @Test
    @DisplayName("Rule 2: Explicit 7-Schema Ownership — every @Entity must declare @Table(schema) in the 7 domain schemas")
    void allJpaEntitiesMustDeclareValidDomainSchema() {
        ArchCondition<JavaClass> declareValidDomainSchema = new ArchCondition<>("declare @Table(schema) in " + VALID_DOMAIN_SCHEMAS) {
            @Override
            public void check(JavaClass item, ConditionEvents events) {
                if (!item.isAnnotatedWith(Table.class)) {
                    events.add(SimpleConditionEvent.violated(item,
                            item.getFullName() + " is annotated with @Entity but missing @Table(schema = ...)"));
                    return;
                }
                Table table = item.getAnnotationOfType(Table.class);
                String schema = table.schema();
                if (schema == null || !VALID_DOMAIN_SCHEMAS.contains(schema)) {
                    events.add(SimpleConditionEvent.violated(item,
                            item.getFullName() + " declares invalid @Table(schema = \"" + schema + "\"); expected one of " + VALID_DOMAIN_SCHEMAS));
                }
            }
        };

        classes()
                .that().areAnnotatedWith(Entity.class)
                .should(declareValidDomainSchema)
                .because("Every JPA @Entity must be pinned to one of the 7 isolated PostgreSQL schemas created in V13 (P4-W1-T01)")
                .check(productionClasses);
    }

    @Test
    @DisplayName("Rule 3: Controller Layering — controllers must never depend directly on any repository package")
    void controllersMustNotDependOnRepositories() {
        noClasses()
                .that().resideInAPackage("..controller..")
                .should().dependOnClassesThat().resideInAPackage("..repository..")
                .because("Controllers must delegate through services and never bypass business invariants via direct repository access")
                .check(productionClasses);
    }

    @Test
    @DisplayName("Rule 4: Analytics Read-Only Isolation — analytics must never access any repository package directly")
    void analyticsModuleMustNotAccessRepositoriesDirectly() {
        noClasses()
                .that().resideInAPackage("com.MyBooking.analytics..")
                .should().dependOnClassesThat().resideInAPackage("..repository..")
                .because("Analytics is a read-only aggregator consuming domain services/ports, never raw repositories")
                .check(productionClasses);
    }

    @Test
    @DisplayName("Rule 5: Port Adapter Discipline — all common.port implementations must live in ..adapter.. and carry @Component")
    void portImplementationsMustBeAdapterComponents() {
        classes()
                .that().implement(com.tngtech.archunit.base.DescribedPredicate.describe(
                        "interface in com.MyBooking.common.port",
                        c -> c.getPackageName().equals("com.MyBooking.common.port")))
                .should().resideInAPackage("..adapter..")
                .andShould().beAnnotatedWith(Component.class)
                .because("Cross-module Port implementations must be explicit @Component adapters inside their owning module's adapter package (P4-W1-T03)")
                .check(productionClasses);
    }

    @Test
    @DisplayName("Rule 6: Zero Cross-Module Service & Adapter Cycles — business module services/adapters must be acyclic")
    void moduleServicesAndAdaptersMustBeFreeOfCycles() {
        JavaClasses serviceAndAdapterClasses = new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages(
                        "com.MyBooking.auth.service", "com.MyBooking.auth.adapter",
                        "com.MyBooking.employee.service", "com.MyBooking.employee.adapter",
                        "com.MyBooking.announcement.service",
                        "com.MyBooking.room.service", "com.MyBooking.room.adapter",
                        "com.MyBooking.installation.service", "com.MyBooking.installation.adapter",
                        "com.MyBooking.reservation.service", "com.MyBooking.reservation.adapter",
                        "com.MyBooking.event.service", "com.MyBooking.event.adapter",
                        "com.MyBooking.loyalty.service", "com.MyBooking.loyalty.adapter",
                        "com.MyBooking.feedback.service",
                        "com.MyBooking.analytics.service"
                );

        slices()
                .matching("com.MyBooking.(*)..")
                .should().beFreeOfCycles()
                .because("Business module services and adapters must remain strictly acyclic to preserve clean microservice extraction boundaries")
                .check(serviceAndAdapterClasses);
    }
}
