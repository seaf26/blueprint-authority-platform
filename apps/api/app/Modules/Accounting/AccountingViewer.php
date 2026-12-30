<?php

namespace App\Modules\Accounting;

/** What one person may do in their own company's books, worked out from their current roles (spec 370). */
final readonly class AccountingViewer
{
    /**
     * @param  list<string>  $directorContracts
     * @param  list<string>  $managerContracts  contracts whose tender the person manages as Contracts Manager
     * @param  list<string>  $siteManagerContracts
     * @param  list<string>  $siteContracts  contracts where the person works on site, Site Managers included
     */
    public function __construct(
        public string $accountId,
        public string $companyId,
        public bool $isAccountant,
        public array $directorContracts,
        public array $managerContracts,
        public array $siteManagerContracts,
        public array $siteContracts,
    ) {}

    public function isDirector(): bool
    {
        return $this->directorContracts !== [];
    }

    /** The accounts list, the settings and the files belong to the whole company. */
    public function seesCompanyBooks(): bool
    {
        return $this->isAccountant || $this->isDirector();
    }

    public function seesAnyMoney(): bool
    {
        return $this->seesCompanyBooks() || $this->managerContracts !== [];
    }

    /** Bills, costs and profit of one place. Null is the head office. */
    public function seesMoneyOf(?string $placeId, bool $isContract): bool
    {
        return $this->isAccountant || $this->directs($placeId, $isContract)
            || ($placeId !== null && in_array($placeId, $this->managerContracts, true));
    }

    /** A Director answers for their own contracts, and for what belongs to no contract in the app. */
    public function directs(?string $placeId, bool $isContract): bool
    {
        return $isContract ? in_array($placeId, $this->directorContracts, true) : $this->isDirector();
    }

    public function writesBudget(string $placeId): bool
    {
        return $this->isAccountant || in_array($placeId, $this->managerContracts, true);
    }

    public function seesPercentagesOf(string $placeId): bool
    {
        return in_array($placeId, $this->siteManagerContracts, true);
    }

    public function isEmpty(): bool
    {
        return ! $this->seesAnyMoney() && $this->siteContracts === [];
    }
}
