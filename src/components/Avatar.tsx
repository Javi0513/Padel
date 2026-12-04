import type { Avatar as AvatarT } from '../data/types'

export function Avatar({ avatar, size = 40 }: { avatar: AvatarT; size?: number }) {
  return (
    <span className="avatar" style={{ background: avatar.color, width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
      {avatar.iniciales}
    </span>
  )
}
