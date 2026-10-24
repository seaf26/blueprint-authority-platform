<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\DTOs\CreateCustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Repositories\Contracts\CompanyRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use DomainException;

final readonly class CustomerAccountService
{
    public function __construct(private CompanyRepository $companies, private CustomerAccountRepository $accounts) {}

    public function create(CreateCustomerAccount $command): CustomerAccount
    {
        if ($this->accounts->find($command->id) !== null) {
            throw new DomainException('A customer account already has a company membership.');
        }

        $company = $this->companies->find($command->companyId);
        if ($company === null || $company->status !== 'active') {
            throw new DomainException('Customer accounts require an active company.');
        }

        if ($command->label === '') {
            throw new DomainException('Customer account label is required.');
        }

        return $this->accounts->save(new CustomerAccount([
            'id' => $command->id,
            'company_id' => $command->companyId,
            'label' => $command->label,
            'status' => 'active',
            'record_version' => 1,
        ]));
    }
}
