<?php

namespace App\Modules\Tender\Services;

use App\Modules\Tender\Repositories\Contracts\TenderPackageRepository;

final readonly class ListActiveTenderWorkFields
{
    public function __construct(private TenderPackageRepository $packages) {}

    /** @return list<array{id:string,code:string,label:string}> */
    public function execute(): array
    {
        return $this->packages->activeWorkFields();
    }
}
