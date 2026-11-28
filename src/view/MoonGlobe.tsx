import { Html, OrbitControls, useGLTF } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { sites, type Site } from '../data/sites'
import { latLonToVec, vectorToLatLon } from '../model/coords'

const DESCEND_DISTANCE = 1.78
const MOON_URL = `${import.meta.env.BASE_URL}models/Moon_NASA_LRO_8k_Topo_Small.glb`
const PIN_LIFT = 0.016

function FrameCamera({ lat, lon }: { lat: number; lon: number }) {
  const camera = useThree((state) => state.camera)
  useLayoutEffect(() => {
    const [x, y, z] = latLonToVec(lat, lon, 3.35)
    camera.position.set(x, y, z)
    camera.lookAt(0, 0, 0)
  }, [camera, lat, lon])
  return null
}

function ZoomWatcher({ onDescend }: { onDescend: (lat: number, lon: number) => void }) {
  const camera = useThree((state) => state.camera)
  const fired = useRef(false)
  useFrame(() => {
    if (fired.current) return
    if (camera.position.length() >= DESCEND_DISTANCE) return
    fired.current = true
    const { lat, lon } = vectorToLatLon(camera.position.x, camera.position.y, camera.position.z)
    onDescend(lat, lon)
  })
  return null
}

function fitMoon(source: THREE.Object3D) {
  const root = source.clone(true)
  root.updateMatrixWorld(true)
  const vertex = new THREE.Vector3()
  let maxRadius = 0
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const position = mesh.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i += 1) {
      vertex.fromBufferAttribute(position, i)
      mesh.localToWorld(vertex)
      maxRadius = Math.max(maxRadius, vertex.length())
    }
  })
  root.scale.setScalar(1 / maxRadius)
  return root
}

function MoonBody() {
  const { scene } = useGLTF(MOON_URL)
  // The LRO map is centered on 0° longitude, and that point already lies on +X,
  // which is latLonToVec(0, 0). Poles are ±Y. No yaw correction.
  const moon = useMemo(() => fitMoon(scene), [scene])
  return <primitive object={moon} />
}

function MoonPlaceholder() {
  return (
    <mesh>
      <sphereGeometry args={[1, 48, 48]} />
      <meshStandardMaterial color="#8a847c" roughness={1} metalness={0} />
    </mesh>
  )
}

function poleLabelTexture(label: 'N' | 'S') {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.font = '500 168px "IBM Plex Mono", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 28
  ctx.strokeStyle = 'rgba(7, 8, 12, 0.92)'
  ctx.strokeText(label, 128, 136)
  ctx.fillStyle = '#fff8ee'
  ctx.fillText(label, 128, 136)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function PoleMarker({ label, lat }: { label: 'N' | 'S'; lat: number }) {
  const map = useMemo(() => poleLabelTexture(label), [label])
  const position = latLonToVec(lat, 0, 1.02)
  const group = useRef<THREE.Group>(null)
  const [facing, setFacing] = useState(true)
  const scratch = useMemo(() => new THREE.Vector3(), [])

  useFrame(({ camera }) => {
    if (!group.current) return
    group.current.getWorldPosition(scratch)
    const normal = scratch.clone().normalize()
    const towardCamera = camera.position.clone().sub(scratch).normalize()
    const next = normal.dot(towardCamera) > 0.02
    setFacing((current) => (current === next ? current : next))
  })

  return (
    <group ref={group} position={position}>
      <sprite scale={0.09} visible={facing} renderOrder={2}>
        <spriteMaterial map={map} transparent depthTest={false} depthWrite={false} />
      </sprite>
    </group>
  )
}

function SiteMarker({ site, onSelect }: { site: Site; onSelect: (id: string) => void }) {
  const position = latLonToVec(site.lat, site.lon, 1 + PIN_LIFT)
  const group = useRef<THREE.Group>(null)
  const [facing, setFacing] = useState(true)
  const scratch = useMemo(() => new THREE.Vector3(), [])

  useFrame(({ camera }) => {
    if (!group.current) return
    group.current.getWorldPosition(scratch)
    const normal = scratch.clone().normalize()
    const towardCamera = camera.position.clone().sub(scratch).normalize()
    const next = normal.dot(towardCamera) > 0.2
    setFacing((current) => (current === next ? current : next))
  })

  return (
    <group ref={group} position={position}>
      <mesh visible={facing}>
        <sphereGeometry args={[0.012, 12, 12]} />
        <meshBasicMaterial color="#f0a35e" />
      </mesh>
      {facing ? (
        <Html distanceFactor={2.8} center zIndexRange={[20, 0]} style={{ pointerEvents: 'auto' }}>
          <button type="button" className="globe-pin" onClick={() => onSelect(site.id)}>
            <i />
            {site.name}
          </button>
        </Html>
      ) : null}
    </group>
  )
}

export function MoonGlobe({
  focus,
  onDescend,
  onSelect,
}: {
  focus: { lat: number; lon: number }
  onDescend: (lat: number, lon: number) => void
  onSelect: (id: string) => void
}) {
  return (
    <Canvas camera={{ fov: 38, near: 0.01, far: 20 }} dpr={[1, 2]} gl={{ antialias: true }}>
      <color attach="background" args={['#07080c']} />
      <ambientLight intensity={0.045} />
      <directionalLight position={[4.5, 1.4, 2.2]} intensity={2.6} color="#fff4e8" />
      <FrameCamera lat={focus.lat} lon={focus.lon} />
      <Suspense fallback={<MoonPlaceholder />}>
        <MoonBody />
      </Suspense>
      <PoleMarker label="N" lat={90} />
      <PoleMarker label="S" lat={-90} />
      {sites.map((site) => (
        <SiteMarker key={site.id} site={site} onSelect={onSelect} />
      ))}
      <ZoomWatcher onDescend={onDescend} />
      <OrbitControls enablePan={false} enableDamping minDistance={1.62} maxDistance={6.5} rotateSpeed={0.55} zoomSpeed={0.7} />
    </Canvas>
  )
}

useGLTF.preload(MOON_URL)
