<?php

namespace Tests\Unit\ControlledEvidence;

use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use PHPUnit\Framework\TestCase;

final class PrivateEvidenceStreamCompletionTest extends TestCase
{
    public function test_only_exact_complete_non_aborted_stream_is_accepted(): void
    {
        $stream = fopen('php://memory', 'r+');
        fwrite($stream, 'synthetic-file');

        self::assertSame(14, PrivateEvidenceStreamCompletion::expectedBytes($stream));
        self::assertNull(PrivateEvidenceStreamCompletion::expectedBytes(false));
        self::assertTrue(PrivateEvidenceStreamCompletion::isComplete($stream, 14, false));
        self::assertFalse(PrivateEvidenceStreamCompletion::isComplete($stream, 13, false));
        self::assertFalse(PrivateEvidenceStreamCompletion::isComplete($stream, false, false));
        self::assertFalse(PrivateEvidenceStreamCompletion::isComplete($stream, 14, true));
        self::assertFalse(PrivateEvidenceStreamCompletion::isComplete(false, 0, false));

        fclose($stream);
    }
}
