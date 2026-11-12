<?php

namespace Tests\Unit\IdentityAccess;

use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use DomainException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ScopedGrantScopeTest extends TestCase
{
    #[DataProvider('nonCanonicalStoredScopes')]
    public function test_from_stored_rejects_scope_ids_outside_the_declared_kind(
        string $kind,
        ?string $companyId,
        ?string $projectId,
        ?string $tenderId,
        ?string $contractId,
    ): void {
        $this->expectException(DomainException::class);

        ScopedGrantScope::fromStored($kind, $companyId, $projectId, $tenderId, $contractId);
    }

    /** @return iterable<string, array{string, ?string, ?string, ?string, ?string}> */
    public static function nonCanonicalStoredScopes(): iterable
    {
        yield 'company scope with a project ID' => ['company', 'company-a', 'project-a', null, null];
        yield 'project scope with a tender ID' => ['project', null, 'project-a', 'tender-a', null];
        yield 'tender scope with a contract ID' => ['tender', null, 'project-a', 'tender-a', 'contract-a'];
        yield 'contract scope with a tender ID' => ['contract', null, 'project-a', 'tender-a', 'contract-a'];
    }
}
