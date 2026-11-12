<?php

namespace App\Modules\Tender\Services;

final class OwnerTenderCompanyType
{
    /** @param list<string> $companyTypes */
    public static function accepts(array $companyTypes): bool
    {
        return array_intersect(['Owner', 'Client'], $companyTypes) !== [];
    }
}
