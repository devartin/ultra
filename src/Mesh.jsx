import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { keepDrawing } from './shared'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

export default function Mesh({ src }) {
  const ref = useRef()
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true,
      renderer,
      controls,
      observer,
      model
    const el = ref.current
    const dispose = (scene) =>
      scene?.traverse((o) => {
        o.geometry?.dispose()
        for (const material of [o.material].flat().filter(Boolean)) {
          for (const t of Object.values(material)) if (t?.isTexture) t.dispose()
          material.dispose()
        }
      })
    async function init() {
      const manager = new THREE.LoadingManager()
      manager.setURLModifier((url) => {
        if (!url.startsWith('blob:') && !url.startsWith('data:'))
          throw new Error('External links are disabled.')
        return url
      })
      const file = await fetch(src)
      if (!file.ok) throw new Error('Missing model')
      const gltf = await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(), '')
      model = gltf.scene
      if (!alive) {
        dispose(model)
        return
      }
      const scene = new THREE.Scene()
      const box = new THREE.Box3().setFromObject(model)
      const center = box.getCenter(new THREE.Vector3()),
        scale = 2 / box.getSize(new THREE.Vector3()).length()
      model.position.sub(center)
      const group = new THREE.Group()
      group.add(model)
      group.scale.setScalar(scale)
      scene.add(group, new THREE.HemisphereLight(0xffffff, 0xd5dcff, 2.35))
      const light = new THREE.DirectionalLight(0xfff4e6, 2)
      light.position.set(3, 4, 5)
      scene.add(light)
      const cam = new THREE.PerspectiveCamera(36, 1, 0.01, 100)
      cam.position.set(0.8, 0.5, 3.15)
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
      renderer.setPixelRatio(Math.min(2, devicePixelRatio))
      el.appendChild(renderer.domElement)
      controls = new OrbitControls(cam, renderer.domElement)
      controls.minDistance = 0.3
      controls.maxDistance = 12
      const render = () => renderer.render(scene, cam)
      controls.addEventListener('change', render)
      observer = new ResizeObserver(() => {
        cam.aspect = el.clientWidth / el.clientHeight
        cam.updateProjectionMatrix()
        renderer.setSize(el.clientWidth, el.clientHeight)
        render()
      })
      observer.observe(el)

      try {
        if (!localStorage.getItem('thumb:' + src)) {
          renderer.setSize(400, 320)
          cam.aspect = 1.25
          cam.updateProjectionMatrix()
          render()
          const small = Object.assign(document.createElement('canvas'), { width: 400, height: 320 })
          small.getContext('2d').drawImage(renderer.domElement, 0, 0, 400, 320)
          keepDrawing('thumb:' + src, small.toDataURL('image/webp', 0.82))
        }
      } catch {}
    }
    init().catch(() => {
      if (alive) setError('Preview unavailable. Export the GLB to open it in a 3D viewer.')
    })
    return () => {
      alive = false
      observer?.disconnect()
      controls?.dispose()
      dispose(model)
      renderer?.dispose()
      renderer?.domElement.remove()
    }
  }, [src])
  return (
    <>
      <div ref={ref} className="meshbox">
        {error}
      </div>
      <p className="sub">Drag to turn it. Scroll to zoom.</p>
    </>
  )
}
