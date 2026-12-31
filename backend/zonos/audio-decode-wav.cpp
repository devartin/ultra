#include "audio-decode.h"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <iterator>

std::vector<float> audio_decode_file(const char *path, int sample_rate, int max_seconds) {
    std::ifstream file(path, std::ios::binary);
    const std::vector<char> data((std::istreambuf_iterator<char>(file)), std::istreambuf_iterator<char>());
    if (data.size() < 44 || std::memcmp(data.data(), "RIFF", 4) || std::memcmp(data.data() + 8, "WAVE", 4)) return {};
    uint16_t channels = 0, bits = 0, kind = 0;
    uint32_t rate = 0;
    size_t start = 0, length = 0;
    for (size_t at = 12; at + 8 <= data.size();) {
        uint32_t size = 0;
        std::memcpy(&size, data.data() + at + 4, 4);
        const size_t body = at + 8;
        if (!std::memcmp(data.data() + at, "fmt ", 4) && size >= 16 && body + 16 <= data.size()) {
            std::memcpy(&kind, data.data() + body, 2);
            std::memcpy(&channels, data.data() + body + 2, 2);
            std::memcpy(&rate, data.data() + body + 4, 4);
            std::memcpy(&bits, data.data() + body + 14, 2);
        } else if (!std::memcmp(data.data() + at, "data", 4)) {
            start = body;
            length = std::min<size_t>(size, data.size() - body);
            break;
        }
        at = body + size + (size & 1);
    }
    if (kind != 1 || bits != 16 || !channels || !rate || !start || sample_rate <= 0) return {};
    const size_t frames = length / (2 * channels);
    if (!frames) return {};
    std::vector<float> mono(frames);
    for (size_t i = 0; i < frames; i++) {
        float sum = 0;
        for (size_t c = 0; c < channels; c++) {
            int16_t value = 0;
            std::memcpy(&value, data.data() + start + 2 * (i * channels + c), 2);
            sum += value / 32768.0f;
        }
        mono[i] = sum / channels;
    }
    const double step = double(rate) / sample_rate;
    const size_t count = std::min<size_t>(size_t(frames / step), size_t(sample_rate) * max_seconds);
    std::vector<float> samples(count);
    for (size_t i = 0; i < count; i++) {
        const double place = i * step;
        const size_t left = std::min<size_t>(size_t(place), frames - 1), right = std::min(left + 1, frames - 1);
        const float mix = float(place - left);
        samples[i] = mono[left] * (1 - mix) + mono[right] * mix;
    }
    return samples;
}
