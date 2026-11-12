<?php

namespace App\Modules\IdentityAccess\Projects;

final readonly class ProjectReadReference
{
    public function __construct(
        public string $id,
        public string $label,
        public int $recordVersion,
        public ?string $ownerCompanyId = null,
        public ?string $recordState = null,
        public ?int $settingsVersion = null,
        public ?string $timezone = null,
        public ?string $currency = null,
        public ?string $uiLocale = null,
        public ?string $country = null,
    ) {}
}
