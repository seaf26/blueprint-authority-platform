<?php

namespace App\Modules\IdentityAccess\Scopes;

use DomainException;

final readonly class ScopedGrantScope
{
    private function __construct(
        public string $kind,
        public ?string $companyId,
        public ?string $projectId,
        public ?string $tenderId,
        public ?string $contractId,
    ) {}

    public static function company(string $companyId): self
    {
        return new self('company', $companyId, null, null, null);
    }

    public static function project(string $projectId): self
    {
        return new self('project', null, $projectId, null, null);
    }

    public static function tender(string $projectId, string $tenderId): self
    {
        return new self('tender', null, $projectId, $tenderId, null);
    }

    public static function contract(string $projectId, string $contractId): self
    {
        return new self('contract', null, $projectId, null, $contractId);
    }

    public static function fromStored(string $kind, ?string $companyId, ?string $projectId, ?string $tenderId, ?string $contractId): self
    {
        return match ($kind) {
            'company' => $companyId === null || $projectId !== null || $tenderId !== null || $contractId !== null
                ? throw new DomainException('A company scope needs only a company ID.')
                : self::company($companyId),
            'project' => $projectId === null || $companyId !== null || $tenderId !== null || $contractId !== null
                ? throw new DomainException('A project scope needs only a project ID.')
                : self::project($projectId),
            'tender' => $projectId === null || $tenderId === null || $companyId !== null || $contractId !== null
                ? throw new DomainException('A tender scope needs only project and tender IDs.')
                : self::tender($projectId, $tenderId),
            'contract' => $projectId === null || $contractId === null || $companyId !== null || $tenderId !== null
                ? throw new DomainException('A contract scope needs only project and contract IDs.')
                : self::contract($projectId, $contractId),
            default => throw new DomainException('Unsupported grant scope.'),
        };
    }

    public function matches(self $other): bool
    {
        return $this->kind === $other->kind
            && $this->companyId === $other->companyId
            && $this->projectId === $other->projectId
            && $this->tenderId === $other->tenderId
            && $this->contractId === $other->contractId;
    }
}
