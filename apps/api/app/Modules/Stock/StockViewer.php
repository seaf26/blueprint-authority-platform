<?php

namespace App\Modules\Stock;

/** What one person may do in their own company's stores, worked out from their current roles (spec 366). */
final readonly class StockViewer
{
    /** @param  array<string,list<string>>  $contractRoles  contract id => contractor roles held on it now */
    public function __construct(
        public string $accountId,
        public string $companyId,
        public bool $isAdministrator,
        public bool $keepsMainStore,
        public array $contractRoles,
    ) {}

    public function sees(object $store): bool
    {
        return $this->isAdministrator || $this->keepsMainStore
            || ($store->kind === 'main' ? $this->contractRoles !== [] : isset($this->contractRoles[$store->contract_id]));
    }

    public function keeps(object $store): bool
    {
        return $store->kind === 'main' ? $this->keepsMainStore : $this->holds($store, 'contractor-storekeeper');
    }

    public function isEngineer(object $store): bool
    {
        return $this->holds($store, 'contractor-site-engineer');
    }

    public function isSiteManager(object $store): bool
    {
        return $this->holds($store, 'contractor-site-manager');
    }

    /** The main store belongs to no contract, so any Contractor Director of the company answers for it. */
    public function isDirector(object $store): bool
    {
        return $store->kind === 'main'
            ? in_array('contractor-director', array_merge([], ...array_values($this->contractRoles)), true)
            : $this->holds($store, 'contractor-director');
    }

    public function asks(object $store): bool
    {
        return $this->isEngineer($store) || $this->isSiteManager($store);
    }

    public function plans(object $store): bool
    {
        return $this->isSiteManager($store) || $this->holds($store, 'contractor-director');
    }

    public function editsMaterials(): bool
    {
        if ($this->isAdministrator || $this->keepsMainStore) {
            return true;
        }
        foreach ($this->contractRoles as $roles) {
            if (in_array('contractor-storekeeper', $roles, true)) {
                return true;
            }
        }

        return false;
    }

    /** The person who handed over never confirms; when a Site Engineer keeps the store, the Site Manager confirms. */
    public function confirms(object $store, object $issue): bool
    {
        if ($issue->state !== 'handed-over' || $issue->handed_by_account_id === $this->accountId) {
            return false;
        }

        return $this->isSiteManager($store) || ($this->isEngineer($store) && $issue->asked_by_account_id !== $issue->handed_by_account_id);
    }

    private function holds(object $store, string $role): bool
    {
        return $store->contract_id !== null && in_array($role, $this->contractRoles[$store->contract_id] ?? [], true);
    }
}
