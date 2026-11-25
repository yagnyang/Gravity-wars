import os
import UnityPy

apk_path = 'com-alternativecontrols-comet-134-63031156-ad272eff8ae6dbdf7d288217b13f9fa0.apk'
output_dir = 'comet-web/public/assets'
sprites_dir = os.path.join(output_dir, 'sprites')
audio_dir = os.path.join(output_dir, 'audio')

os.makedirs(sprites_dir, exist_ok=True)
os.makedirs(audio_dir, exist_ok=True)

env = UnityPy.load(apk_path)

print('Iterating through Unity assets in APK...')
extracted_sprites = {}
extracted_audio = {}

for obj in env.objects:
    if obj.type.name in ['Texture2D', 'Sprite']:
        try:
            data = obj.read()
            name = getattr(data, 'm_Name', None) or getattr(data, 'name', None) or f"{obj.type.name}_{obj.path_id}"
            
            # Avoid generic default unity font/material textures if not interesting
            if hasattr(data, 'image') and data.image:
                w, h = data.image.size
                if w > 4 and h > 4: # Ignore 1x1 white dummy textures
                    file_name = f"{name}.png"
                    # If duplicate name, append path_id
                    if file_name in extracted_sprites:
                        file_name = f"{name}_{obj.path_id}.png"
                    
                    out_path = os.path.join(sprites_dir, file_name)
                    data.image.save(out_path)
                    extracted_sprites[file_name] = (w, h)
        except Exception as e:
            pass

    elif obj.type.name == 'AudioClip':
        try:
            data = obj.read()
            name = getattr(data, 'm_Name', None) or getattr(data, 'name', None) or f"audio_{obj.path_id}"
            for sample_name, sample_data in data.samples.items():
                out_name = f"{name}.wav"
                if out_name in extracted_audio:
                    out_name = f"{name}_{obj.path_id}.wav"
                out_path = os.path.join(audio_dir, out_name)
                with open(out_path, 'wb') as f:
                    f.write(sample_data)
                extracted_audio[out_name] = len(sample_data)
        except Exception as e:
            pass

print(f"Extracted {len(extracted_sprites)} unique sprites/textures and {len(extracted_audio)} audio clips.")
print("\n--- High-Value Sprites Extracted (Sample) ---")
for fn, dims in list(extracted_sprites.items())[:60]:
    print(f"  {fn:<40} ({dims[0]}x{dims[1]})")

print("\n--- Audio Clips Extracted ---")
for an, size in extracted_audio.items():
    print(f"  {an:<40} ({size} bytes)")
