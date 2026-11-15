/** 꼬리로 남기는 지난 자리의 수. 이 프레임 수만큼 지나면 꼬리가 완전히 사라진다 */
export const TRAIL_LENGTH = 14

/** 꼬리가 프레임마다 흐려지는 비율 (이전 프레임 값의 몇 배인지) */
const FADE = 0.82

/**
 * 입자의 지난 자리 목록(`[x0, y0, x1, y1, …]`, 가장 새 점이 맨 끝)에 새 자리를 더하고, `TRAIL_LENGTH + 1` 개를
 * 넘으면 가장 오래된 점부터 버린다.
 *
 * 화면을 반투명한 바탕색으로 덮어 서서히 지우는 방식은 8비트 색을 반올림하느라 바탕에 아주 약한 선이 영영 남는다
 * (입자가 지나간 길이 희미하게 보임). 대신 매 프레임 화면을 완전히 지우고 이 점들로 꼬리를 그리면, 꼬리가 정해진
 * 길이만큼만 남고 그 뒤에는 정확히 사라진다.
 */
export function pushPoint(points: number[], x: number, y: number, max = TRAIL_LENGTH + 1): void {
  points.push(x, y)
  if (points.length > max * 2) points.splice(0, points.length - max * 2)
}

/** 꼬리의 `age` 번째(0 이 가장 새 것) 조각의 투명도: 프레임마다 `FADE` 배로 흐려진다 */
export function trailAlpha(age: number): number {
  return Math.pow(FADE, age)
}

/** 입자 색(hue)이 처음 정해지는 범위: 200 이상 320 미만 */
const HUE_MIN = 200
const HUE_SPAN = 120
/**
 * 꼬리를 그릴 때 색을 이 수만큼의 칸으로 묶는다. 입자마다 따로 그으면 한 프레임에 선을 수천 번 긋느라 느려져서,
 * 같은 칸의 입자들의 같은 나이 조각을 한 번에 긋는다(색 차이는 칸 사이 15° 라서 눈에 안 띈다).
 */
export const HUE_BUCKETS = 8

/** 색(hue)이 속한 칸 번호 (0 ~ `HUE_BUCKETS` − 1). 범위 밖은 양 끝 칸 */
export function hueBucket(hue: number): number {
  const bucket = Math.floor(((hue - HUE_MIN) / HUE_SPAN) * HUE_BUCKETS)
  return Math.min(HUE_BUCKETS - 1, Math.max(0, bucket))
}

/** 칸의 대표 색(hue): 칸의 가운데 */
export function bucketHue(bucket: number): number {
  return HUE_MIN + ((bucket + 0.5) * HUE_SPAN) / HUE_BUCKETS
}
