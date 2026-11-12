<?php

namespace App\Modules\Tender\Repositories\Contracts;

interface TenderStatusRepository
{
    /** @return array<string,mixed>|null A deliberately non-sensitive package and deadline projection. */
    public function packageStatus(string $tenderId): ?array;

    /** @return array{registered:int,qualified:int,disqualified:int,bidSubmitted:int,noBidQualified:int,pendingItems:list<array{kind:string,recordId:string,accountableParty:string,ageMinutes:int}>}|null */
    public function ownerStatus(string $tenderId, string $packageBusinessVersion): ?array;

    /** @return array{registration:string,qualification:string,acknowledgedAddendumNumbers:list<int>,bidStatus:string,clarificationIds:list<string>}|null */
    public function contractorStatus(string $tenderId, string $companyId, string $packageBusinessVersion): ?array;
}
