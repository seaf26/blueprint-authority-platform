<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\DTOs\CreateCompany;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Repositories\Contracts\CompanyRepository;
use DomainException;

final readonly class CompanyService
{
    public function __construct(private CompanyRepository $companies) {}

    public function create(CreateCompany $command): Company
    {
        if ($this->companies->find($command->id) !== null) {
            throw new DomainException('Company already exists.');
        }

        $allowedTypes = ['Owner', 'Consultant', 'Contractor'];
        if ($command->label === '' || $command->types === [] || count($command->types) !== count(array_unique($command->types)) || array_diff($command->types, $allowedTypes) !== []) {
            throw new DomainException('Company types must be unique values from the approved identity catalogue.');
        }

        return $this->companies->save(new Company([
            'id' => $command->id,
            'label' => $command->label,
            'company_types' => $command->types,
            'status' => 'active',
            'record_version' => 1,
        ]));
    }
}
