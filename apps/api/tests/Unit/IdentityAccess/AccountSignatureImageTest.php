<?php

namespace Tests\Unit\IdentityAccess;

use App\Modules\IdentityAccess\Services\AccountSignatures;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class AccountSignatureImageTest extends TestCase
{
    #[Test]
    public function only_transparent_pngs_of_a_sensible_size_are_accepted(): void
    {
        $this->assertSame([400, 120], AccountSignatures::transparentPngSize($this->png(400, 120, true)));
        $this->assertNull(AccountSignatures::transparentPngSize($this->png(400, 120, false)), 'no alpha channel');
        $this->assertNull(AccountSignatures::transparentPngSize($this->opaqueRgba()), 'alpha channel but solid paper background');
        $this->assertNull(AccountSignatures::transparentPngSize($this->png(20, 10, true)), 'too small');
        $this->assertNull(AccountSignatures::transparentPngSize($this->png(2400, 120, true)), 'too wide');
        $this->assertNull(AccountSignatures::transparentPngSize(''), 'empty');
        $this->assertNull(AccountSignatures::transparentPngSize('GIF89a'.str_repeat("\0", 40)), 'not a PNG');
        $this->assertNull(AccountSignatures::transparentPngSize($this->jpeg()), 'JPEG has no transparency');
        $this->assertNull(AccountSignatures::transparentPngSize(str_repeat('x', AccountSignatures::MAX_BYTES + 1)), 'too big');
    }

    private function png(int $width, int $height, bool $alpha): string
    {
        $image = imagecreatetruecolor($width, $height);
        if ($alpha) {
            imagealphablending($image, false);
            imagesavealpha($image, true);
            imagefill($image, 0, 0, imagecolorallocatealpha($image, 0, 0, 0, 127));
        }
        imageline($image, 5, 5, $width - 5, $height - 5, imagecolorallocate($image, 20, 30, 120));
        ob_start();
        imagepng($image);

        return (string) ob_get_clean();
    }

    private function opaqueRgba(): string
    {
        $image = imagecreatetruecolor(400, 120);
        imagealphablending($image, false);
        imagesavealpha($image, true);
        imagefill($image, 0, 0, imagecolorallocatealpha($image, 240, 236, 225, 0));
        ob_start();
        imagepng($image);

        return (string) ob_get_clean();
    }

    private function jpeg(): string
    {
        $image = imagecreatetruecolor(400, 120);
        ob_start();
        imagejpeg($image);

        return (string) ob_get_clean();
    }
}
