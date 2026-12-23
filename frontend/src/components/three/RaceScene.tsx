import React, { useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { MapEnvironment } from './MapEnvironment';
import { VehicleMesh, VehiclePhysicsSlot } from './VehicleMesh';

export interface RacerBlueprint {
  id: string;
  name: string;
  vehicleId: string;
  color: string;
  isPlayer: boolean;
}

export interface RacePhysicsState {
  isRacing: boolean;
  playerSpeedKmh: number;
  playerAccelState: 'boost' | 'brake' | 'cruise';
  playerProgress: number;
  cameraAngle: 'chase' | 'cockpit' | 'low' | 'aerial';
  cameraShake: boolean;
  racerSlots: Record<string, VehiclePhysicsSlot>;
}

const PhysicsDriver: React.FC<{
  physicsRef: React.MutableRefObject<RacePhysicsState>;
  scrollSpeedRef: React.MutableRefObject<number>;
}> = ({ physicsRef, scrollSpeedRef }) => {
  const { camera } = useThree();
  const targetPos = useRef(new THREE.Vector3(0, 3.35, 8.8));
  const lastFovRef = useRef(54);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const p = physicsRef.current;
    const t = state.clock.elapsedTime;

    // Smooth exponential scroll speed ramp (never snaps or stutters!)
    const desiredScroll = p.isRacing ? 6 + p.playerSpeedKmh * 0.34 : 11;
    scrollSpeedRef.current = THREE.MathUtils.lerp(scrollSpeedRef.current, desiredScroll, Math.min(1, delta * 9));

    const speedNorm = Math.min(1.4, (p.isRacing ? p.playerSpeedKmh : 60) / 220);
    const boostPull = p.isRacing ? (p.playerAccelState === 'boost' ? 0.45 : p.playerAccelState === 'brake' ? -0.35 : 0) : 0;
    const shake =
      p.cameraShake && p.isRacing && speedNorm > 0.2
        ? Math.sin(t * 28) * 0.02 * speedNorm + (p.playerAccelState === 'brake' ? Math.sin(t * 42) * 0.03 : 0)
        : 0;

    if (p.cameraAngle === 'cockpit') {
      targetPos.current.set(shake, 1.46, -0.35 - boostPull * 0.12);
    } else if (p.cameraAngle === 'low') {
      targetPos.current.set(shake, 1.85, 7.2 + speedNorm * 0.8 + boostPull);
    } else if (p.cameraAngle === 'aerial') {
      targetPos.current.set(shake, 11.4, 12.2 + boostPull);
    } else {
      targetPos.current.set(shake, 3.35 + speedNorm * 0.18, 8.8 + speedNorm * 1.0 + boostPull);
    }

    camera.position.lerp(targetPos.current, Math.min(1, delta * 6.5));
    const lookZ = p.cameraAngle === 'cockpit' ? -20 : -9.5;
    const lookY = p.cameraAngle === 'aerial' ? -0.5 : p.cameraAngle === 'cockpit' ? 1.0 : -1.15;
    camera.lookAt(0, lookY, lookZ);

    // Only call updateProjectionMatrix() when FOV actually changes noticeably!
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const pCam = camera as THREE.PerspectiveCamera;
      const targetFov = 52 + speedNorm * 8.5 + (p.isRacing && p.playerAccelState === 'boost' ? 3.5 : p.isRacing && p.playerAccelState === 'brake' ? -2.8 : 0);
      const nextFov = THREE.MathUtils.lerp(lastFovRef.current, targetFov, Math.min(1, delta * 6));
      if (Math.abs(nextFov - lastFovRef.current) > 0.08) {
        lastFovRef.current = nextFov;
        pCam.fov = nextFov;
        pCam.updateProjectionMatrix();
      }
    }
  });

  return null;
};

interface RaceSceneProps {
  mapId: string;
  racers: RacerBlueprint[];
  physicsRef: React.MutableRefObject<RacePhysicsState>;
  shadows?: boolean;
}

export const RaceScene: React.FC<RaceSceneProps> = React.memo(({
  mapId,
  racers,
  physicsRef,
  shadows = true,
}) => {
  const scrollSpeedRef = useRef(11);

  return (
    <Canvas
      shadows={shadows}
      dpr={[1, 1.5]}
      camera={{ position: [0, 3.35, 8.8], fov: 54, near: 0.1, far: 340 }}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.15,
      }}
      className="w-full h-full"
    >
      <PhysicsDriver physicsRef={physicsRef} scrollSpeedRef={scrollSpeedRef} />
      <MapEnvironment mapId={mapId} scrollSpeedRef={scrollSpeedRef} shadows={shadows} />

      {racers.map((racer, idx) => {
        const laneSpread = racers.length === 1 ? 0 : (idx - (racers.length - 1) / 2) * 3.15;
        let slot = physicsRef.current.racerSlots[racer.id];
        if (!slot) {
          slot = { speedKmh: 0, accelState: 'cruise', zOffset: 0, swayOffset: 0 };
          physicsRef.current.racerSlots[racer.id] = slot;
        }
        return (
          <VehicleMesh
            key={racer.id}
            vehicleId={racer.vehicleId}
            color={racer.color}
            accent={racer.isPlayer ? '#f8fafc' : '#94a3b8'}
            physicsSlot={slot}
            position={[laneSpread, 0, 0]}
            isPlayer={racer.isPlayer}
          />
        );
      })}
    </Canvas>
  );
});
