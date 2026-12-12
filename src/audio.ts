let ac: AudioContext | undefined, timer: ReturnType<typeof setInterval> | undefined
let music = false,
  step = 0
function tone(freq: number, time: number, duration: number, v: number, type: OscillatorType = 'sine') {
  if (!ac) return
  const osc = ac.createOscillator(),
    gain = ac.createGain()
  osc.type = type
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0.00001, time)
  gain.gain.exponentialRampToValueAtTime(v, time + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.00001, time + duration)
  osc.connect(gain).connect(ac.destination)
  osc.start(time)
  osc.stop(time + duration + 0.02)
}
function play() {
  if (!ac || !music || document.hidden) return
  const p = [
    0, 7, 12, 16, 19, 16, 12, 7, -3, 4, 9, 12, 16, 19, 16, 12, -5, 2, 7, 11, 14, 18, 19, 14, -7, 0, 5, 9,
    12, 16, 14, 12,
  ]
  const j = step++ % 32
  tone(164.81 * 2 ** (p[j] / 12), ac.currentTime, 1.16, 0.034, 'triangle')
  if (j % 4 === 0) tone(82.4 * 2 ** (p[j - (j % 8)] / 12), ac.currentTime, 1.55, 0.038)
}
export function sound(on: boolean) {
  music = on
  if (timer) clearInterval(timer)
  if (!on || !window.AudioContext) return
  ac ??= new AudioContext()
  void ac.resume()
  play()
  timer = setInterval(play, 282)
}
export function chime(end = false) {
  if (music && ac) {
    tone(end ? 329.63 : 698.46, ac.currentTime, 0.22, 0.05)
    tone(end ? 493.88 : 880, ac.currentTime + 0.09, 0.24, 0.04)
  }
}
