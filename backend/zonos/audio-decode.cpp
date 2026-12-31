#include "audio-decode.h"
#include <AudioToolbox/AudioToolbox.h>
#include <CoreFoundation/CoreFoundation.h>
#include <cmath>
#include <cstring>
#include <memory>

std::vector<float> audio_decode_file(const char *path, int sample_rate, int max_seconds) {
    auto url = CFURLCreateFromFileSystemRepresentation(nullptr,
        reinterpret_cast<const UInt8 *>(path), std::strlen(path), false);
    if (!url) return {};
    ExtAudioFileRef source = nullptr;
    auto status = ExtAudioFileOpenURL(url, &source);
    CFRelease(url);
    if (status || !source) return {};
    std::unique_ptr<OpaqueExtAudioFile, decltype(&ExtAudioFileDispose)> file(source, ExtAudioFileDispose);

    AudioStreamBasicDescription format{};
    format.mSampleRate = sample_rate;
    format.mFormatID = kAudioFormatLinearPCM;
    format.mFormatFlags = kAudioFormatFlagsNativeFloatPacked;
    format.mFramesPerPacket = format.mChannelsPerFrame = 1;
    format.mBytesPerPacket = format.mBytesPerFrame = sizeof(float);
    format.mBitsPerChannel = 32;
    if (ExtAudioFileSetProperty(source, kExtAudioFileProperty_ClientDataFormat, sizeof(format), &format))
        return {};

    const UInt32 limit = sample_rate * max_seconds;
    std::vector<float> samples(limit);
    UInt32 count = 0;
    while (count < limit) {
        UInt32 frames = limit - count;
        AudioBufferList buffers{};
        buffers.mNumberBuffers = 1;
        buffers.mBuffers[0] = {1, UInt32(frames * sizeof(float)), samples.data() + count};
        if (ExtAudioFileRead(source, &frames, &buffers)) return {};
        if (!frames) break;
        count += frames;
    }
    samples.resize(count);
    for (const auto value : samples) if (!std::isfinite(value)) return {};
    return samples;
}
