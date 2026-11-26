/** 옵션 패널의 구역 가운데 한 번에 하나만 펼치는 것들. 성능 구역은 여기에 들지 않고 따로 열고 닫는다 */
export type OptionSection = 'particles' | 'shape'

/** 구역 머리줄을 눌렀을 때 펼쳐질 구역: 펼친 것을 다시 누르면 접히고, 다른 것을 누르면 그것만 펼쳐진다 */
export function toggleSection(
  open: OptionSection | null,
  clicked: OptionSection,
): OptionSection | null {
  return open === clicked ? null : clicked
}

/** 프리셋을 바꾼 뒤에 펼쳐 둘 구역. 타원 구역은 나선 은하에서만 보여서, 다른 프리셋에 다녀오면 접힌 채로 시작한다 */
export function sectionAfterPresetChange(open: OptionSection | null): OptionSection | null {
  return open === 'shape' ? null : open
}
