/** Vercel 함수는 요청 본문 4.5MB 초과를 거부한다. multipart 여유분을 빼고 4MB 로 제한한다 */
export const MAX_FILE_SIZE = 4 * 1024 * 1024
