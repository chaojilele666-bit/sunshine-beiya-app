Component({
  properties: {
    src:{type:String,value:'',observer(){this.setData({failed:false});}},
    surname:String
  },
  data:{failed:false},
  methods:{failedLoad(){this.setData({failed:true});}}
});
