import React from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { MapEnvironment } from './MapEnvironment';
import { VehicleMesh } from './VehicleMesh';

interface MapPreviewSceneProps {
  mapId: string;
  vehicleId?: string;
  vehicleColor?: string;
}

export const MapPreviewScene: React.FC<MapPreviewSceneProps> = ({
  mapId,
  vehicleId = 'vx-gt',
  vehicleColor = '#38bdf8',
}) => {
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ position: [4.2, 2.9, 7.2], fov: 46, near: 0.1, far: 320 }}
      gl={{
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.15,
      }}
      className="w-full h-full"
    >
      <MapEnvironment mapId={mapId} scrollSpeed={22} shadows={false} />
      <VehicleMesh vehicleId={vehicleId} color={vehicleColor} speed={110} position={[0, 0, 0]} />
    </Canvas>
  );
};
