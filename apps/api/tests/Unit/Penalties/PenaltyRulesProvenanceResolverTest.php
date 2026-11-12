<?php

namespace Tests\Unit\Penalties;

use App\Modules\Penalties\DTOs\PenaltyRulesVersionProvenance;
use App\Modules\Penalties\Repositories\Contracts\PenaltyRulesVersionProvenanceSource;
use App\Modules\Penalties\Services\ResolvePenaltyRulesProvenance;
use App\Modules\Tender\DTOs\IssuedTenderPenaltyRulesProvenance;
use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;
use PHPUnit\Framework\TestCase;

final class PenaltyRulesProvenanceResolverTest extends TestCase
{
    public function test_it_fails_closed_when_penalties_has_not_stored_the_rules_version(): void
    {
        $resolver = new ResolvePenaltyRulesProvenance($this->storedSource(null), $this->reader($this->source()));

        $result = $resolver->resolve('tender-package');

        self::assertSame('unavailable', $result->status);
        self::assertNull($result->mapping);
    }

    public function test_it_derives_the_rules_record_and_business_version_from_the_stored_penalties_source(): void
    {
        $resolver = new ResolvePenaltyRulesProvenance($this->storedSource($this->mapping()), $this->reader($this->source()));

        $result = $resolver->resolve('tender-package');

        self::assertSame('available', $result->status);
        self::assertNotNull($result->mapping);
        self::assertSame('penalty-rules', $result->mapping->rulesRecordType);
        self::assertSame('rules-v3', $result->mapping->rulesRecordId);
        self::assertSame(3, $result->mapping->rulesBusinessVersion);
    }

    public function test_it_fails_closed_for_stale_cross_project_or_mismatched_immutable_provenance(): void
    {
        foreach ([
            new PenaltyRulesVersionProvenance('project', 'tender-package', 6, 'penalty-rules', 'rules-v3', 3, 'file-version', 'file', 'object', str_repeat('a', 64), 'tender.package', 'tender-package', 7),
            new PenaltyRulesVersionProvenance('foreign-project', 'tender-package', 7, 'penalty-rules', 'rules-v3', 3, 'file-version', 'file', 'object', str_repeat('a', 64), 'tender.package', 'tender-package', 7),
            new PenaltyRulesVersionProvenance('project', 'tender-package', 7, 'penalty-rules', 'rules-v3', 3, 'foreign-file-version', 'file', 'object', str_repeat('a', 64), 'tender.package', 'tender-package', 7),
            new PenaltyRulesVersionProvenance('project', 'tender-package', 7, 'penalty-rules', 'rules-v3', 3, 'file-version', 'file', 'object', str_repeat('b', 64), 'tender.package', 'tender-package', 7),
            new PenaltyRulesVersionProvenance('project', 'tender-package', 7, 'penalty-rules', 'rules-v3', 3, 'file-version', 'file', 'object', str_repeat('a', 64), 'tender.package', 'foreign-package', 7),
        ] as $mapping) {
            $resolver = new ResolvePenaltyRulesProvenance($this->storedSource($mapping), $this->reader($this->source()));

            $result = $resolver->resolve('tender-package');

            self::assertSame('unavailable', $result->status);
            self::assertNull($result->mapping);
        }
    }

    public function test_it_fails_closed_when_tender_has_no_issued_penalty_rules_file(): void
    {
        $resolver = new ResolvePenaltyRulesProvenance($this->storedSource($this->mapping()), $this->reader(null));

        $result = $resolver->resolve('tender-package');

        self::assertSame('unavailable', $result->status);
        self::assertNull($result->mapping);
    }

    private function mapping(): PenaltyRulesVersionProvenance
    {
        return new PenaltyRulesVersionProvenance(
            'project', 'tender-package', 7, 'penalty-rules', 'rules-v3', 3,
            'file-version', 'file', 'object', str_repeat('a', 64), 'tender.package', 'tender-package', 7,
        );
    }

    private function source(): IssuedTenderPenaltyRulesProvenance
    {
        return new IssuedTenderPenaltyRulesProvenance(
            'project', 'tender-package', 7, 'file-version', 'file', 'object', str_repeat('a', 64),
            'tender.package', 'tender-package', 7, 'original', null,
        );
    }

    private function storedSource(?PenaltyRulesVersionProvenance $source): PenaltyRulesVersionProvenanceSource
    {
        return new class($source) implements PenaltyRulesVersionProvenanceSource
        {
            public function __construct(private readonly ?PenaltyRulesVersionProvenance $source) {}

            public function findExactForTenderPackage(string $tenderPackageId): ?PenaltyRulesVersionProvenance
            {
                return $this->source?->tenderPackageId === $tenderPackageId ? $this->source : null;
            }
        };
    }

    private function reader(?IssuedTenderPenaltyRulesProvenance $source): IssuedTenderDocumentsRepository
    {
        return new class($source) implements IssuedTenderDocumentsRepository
        {
            public function __construct(private readonly ?IssuedTenderPenaltyRulesProvenance $source) {}

            public function contextForCompany(string $tenderId, string $companyId): ?array
            {
                return null;
            }

            public function issuedVersions(string $tenderId): array
            {
                return [];
            }

            public function findIssuedPenaltyRules(string $tenderPackageId): ?IssuedTenderPenaltyRulesProvenance
            {
                return $this->source?->tenderPackageId === $tenderPackageId ? $this->source : null;
            }

            public function designFreezes(string $tenderId): array
            {
                return [];
            }

            public function attemptEvidence(string $attemptId): array
            {
                return [];
            }

            public function revisionCode(string $projectId, string $revisionId): ?string
            {
                return null;
            }
        };
    }
}
