"use client";

import { Suspense, useEffect } from "react";
import { Canvas } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { ThirdPersonCamera } from "./camera/ThirdPersonCamera";
import { attachInput } from "./input/input";
import { Player } from "./player/Player";
import { GRAVITY } from "./player/playerConfig";
import { Ground } from "./world/Ground";
import { TestCourse } from "./world/TestCourse";
import { ClickToPlay } from "@/components/ui/ClickToPlay";

export default function GameCanvas() {
  useEffect(() => attachInput(), []);

  return (
    <div className="fixed inset-0 bg-sky-200">
      <Canvas
        id="game-canvas"
        shadows
        camera={{ fov: 60, near: 0.1, far: 300 }}
      >
        <color attach="background" args={["#bfe3f5"]} />
        <fog attach="fog" args={["#bfe3f5", 40, 120]} />
        <ambientLight intensity={0.6} />
        <directionalLight
          position={[20, 30, 10]}
          intensity={1.8}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-30}
          shadow-camera-right={30}
          shadow-camera-top={30}
          shadow-camera-bottom={-30}
        />
        <Physics gravity={[0, GRAVITY, 0]}>
          <Ground />
          <TestCourse />
          <Suspense fallback={null}>
            <Player />
          </Suspense>
          <ThirdPersonCamera />
        </Physics>
      </Canvas>
      <ClickToPlay />
    </div>
  );
}
