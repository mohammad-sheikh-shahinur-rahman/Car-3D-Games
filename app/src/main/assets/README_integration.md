# External Rider Integration — README

এই README এ আপনি জানতে পারবেন কিভাবে বাইক রাইডারের জন্য একটি বাহ্যিক GLB মডেল ব্যবহার করতে হবে, যাতে বর্তমান procedural driver ফলব্যাক হিসেবে থাকে।

## ১. মডেল সাইট এবং লাইসেন্স

আমি সুপারিশ করছি:

- [Quadbike rider 3D Model - Sketchfab](https://sketchfab.com/3d-models/quadbike-rider-550da710f41f40e180066c58c2e7e5a7)  
  License: CC Attribution Creative Commons Attribution — [ক্রেডিট দিতে হবে](http://creativecommons.org/licenses/by/4.0/)  
  Format: GLB  
  Triangles: 45.2k, Vertices: 22.6k  
  Simple model of a motorcycle or quadbike rider.

⚠️ লাইসেন্স নিয়ে সাবধান: Sketchfab এর প্রতিটি মডেলের লাইসেন্স আলাদা হয়, তাই এই মডেলটি ব্যবহার করার আগে আপনাকে মডেলের পাতা থেকে লাইসেন্স পৃষ্ঠা থেকে নিশ্চিত হতে হবে। আমি সাধারণ লাইসেন্স বলছি, তবে আপনাকে আরও চেক করতে হবে।

## ২. ফাইল লোকেশন

```
app/src/main/assets/
 ├── people3d.js        (অপরিবর্তিত)
 ├── drivers3d.js       (আপডেট)
 ├── cars3d.js
 ├── game3d.js
 ├── rider3d.js         (নতুন)
 ├── README_integration.md
 └── lib/
      └── three.min.js
      └── GLTFLoader.js   (লাগাতে হবে)
      └── DRACOLoader.js  (যদি মডেল compressed হয়)
```

GLTFLoader.js আর DRACOLoader.js আপনি Three.js r147 এর addon হিসেবে ডাউনলোড করে `lib/` ফোল্ডারে রাখতে পারেন। অথবা একটি CDN লিংক ব্যবহার করতে পারেন, কিন্তু অফলাইনে চালানোর জন্য ফাইল ফোল্ডারে রাখা উচিত।

## ৩. GLTFLoader সেটআপ

`index.html`-এ স্ক্রিপ্টের ক্রম এমন হবে:

```html
<script src="lib/three.min.js"></script>
<script src="lib/GLTFLoader.js"></script>
<script src="lib/DRACOLoader.js"></script>  <!-- only if needed -->
<script src="cars3d.js"></script>
<script src="people3d.js"></script>
<script src="drivers3d.js"></script>
<script src="rider3d.js"></script>
<script src="game3d.js"></script>
<script src="hooks.js"></script>
```

রাইডার মডেলটি `assets/characters/realistic_rider.glb` এ রাখবেন।

## ৪. ক্রেডিট

CC Attribution লাইসেন্সে ক্রেডিট দিতে হয়। তাই আপনি এই মডেলটি ব্যবহার করলে অ্যাপের কোথাও (যেমন About পেজ, বা ক্রেডিট লিস্ট) উল্লেখ করবেন:

> Rider model by Jungle Jim (Sketchfab), licensed under CC BY 4.0.

## ৫. কিভাবে ইন্টিগ্রেট করবেন

`rider3d.js` একটি ফাংশন রাখবে `loadRiderModel(scene)` যেটা GLB লোড করে একটি Group রিটার্ন করবে। তারপর `game3d.js`-এ `buildPlayer` বা `buildTraffic` এর সময় এই মডেলটি বাইকের সাথে attach করবে।

বর্তমান `drivers3d.js`-এর procedural driver ফলব্যাক হিসেবে থাকবে, যদি মডেল লোড না হয়। তাই আপনি চাইলে মডেলটি লোড করবেন, না চাইলে procedural driver ব্যবহার করবেন।

## ৬. পরবর্তী ধাপ

- মডেল ডাউনলোড করে `assets/characters/realistic_rider.glb` এ রাখুন।
- GLTFLoader.js সহ ফাইলগুলো `lib/` ফোল্ডারে রাখুন।
- `rider3d.js` তৈরি করুন।
- `game3d.js`-এ optional rider যোগ করুন।
- ক্রেডিট লিস্টে উল্লেখ করুন।

আশা করি এই README আপনার ইন্টিগ্রেশনে সাহায্য করবে।
